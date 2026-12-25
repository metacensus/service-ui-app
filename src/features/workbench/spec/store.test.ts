import { AnalysisFilter_Operator, AnalysisMeasure_Kind, UnsignedClient } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { createFake } from "../fake/fake";
import { RUN, TOPIC } from "../fake/fixtures";
import { fakeFetch } from "../fake/serve";
import { specTarget } from "../shell/Workbench";
import { contentOf, draftFor } from "./model";
import { SpecStore, STALE_NOTICE } from "./store";
import type { WriteOutcome } from "./write";

const filter = (field: string, value: string) => ({ field, operator: AnalysisFilter_Operator.In, values: [value], acts: [] });

const setup = () => {
  const fake = createFake();
  const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(fake) });
  const store = new SpecStore(api, TOPIC);
  const outcomes: WriteOutcome[] = [];
  store.onWritten = (outcome) => outcomes.push(outcome);
  return { fake, api, store, outcomes };
};

const created = (fake: ReturnType<typeof createFake>) => fake.state().specs.filter((s) => s.id.startsWith("as-new-"));

describe("the spec's writes", () => {
  it("keeps both clauses of two writes sent together while the exploration is held", async () => {
    const { store } = setup();
    store.read({ draft: draftFor(RUN, "s001") });
    await Promise.all([
      store.write({ selection: { outcome: filter("outcome", "toxicity") } }),
      store.write({ selection: { exposure: filter("exposure", "variant") } }),
    ]);
    expect(store.view()?.content.selection).toMatchObject({ outcome: filter("outcome", "toxicity"), exposure: filter("exposure", "variant") });
    expect(store.view()?.revision).toBeUndefined();
  });

  it("creates the spec once, then updates it, when writes follow the one that completes the selection", async () => {
    const { store, fake, outcomes } = setup();
    store.read({ draft: draftFor(RUN, "s001") });
    await store.write({
      selection: { outcome: filter("outcome", "toxicity"), exposure: filter("exposure", "variant"), comparator: filter("comparator", "wild type") },
    });
    const writes = [
      store.write({ selection: { measure: AnalysisMeasure_Kind.OddsRatio } }),
      store.write({ question: "Does the variant raise toxicity?" }),
    ];
    expect(store.getState().saving).toBe(true);
    await Promise.all(writes);

    expect(outcomes.map((o) => o.kind)).toEqual(["held", "created", "saved"]);
    expect(created(fake).map((s) => s.revision)).toEqual([1, 2]);
    expect(store.view()).toMatchObject({ revision: 2, content: { question: "Does the variant raise toxicity?" } });
    expect(store.getState()).toMatchObject({ saving: false, notice: undefined });
  });

  it("works a change out from what the write before it left, so a plan saved just before it is kept", async () => {
    const { store, fake } = setup();
    store.read({ spec: fake.state().specs.filter((s) => s.id === "as1").at(-1)! });
    const step = (name: string, measure: string) => ({ step: name, call: "effect_sizes", params: [{ name: "measure", value: measure }], why: "" });
    const seen: string[][] = [];
    await Promise.all([
      store.write({ plan: [step("s1", "odds_ratio"), step("s2", "odds_ratio")] }),
      store.write((content) => {
        seen.push(content.plan.map((p) => p.step));
        return { plan: content.plan.map((p) => ({ ...p, params: [{ name: "measure", value: "risk_ratio" }] })) };
      }),
    ]);
    expect(seen).toEqual([["s1", "s2"]]);
    expect(store.content()?.plan.map((p) => p.params[0]!.value)).toEqual(["risk_ratio", "risk_ratio"]);
  });

  it("does not apply a write made before the member saw a newer revision, and keeps the notice", async () => {
    const { store, fake, outcomes } = setup();
    const spec = fake.state().specs.filter((s) => s.id === "as1").at(-1)!;
    store.read({ spec });
    const step = { step: "s2", call: "pool", params: [], why: "" };
    // Another member saves a revision that adds a step.
    const other = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(fake) });
    await other.updateAnalysisSpec({ topicId: TOPIC, analysisSpecId: spec.id, expectedRevision: spec.revision, fromProposal: 0, ...contentOf(spec), plan: [...spec.plan, step] });
    let worked = false;
    await Promise.all([
      store.write({ selection: { includeDerived: true } }),
      store.write((content) => {
        worked = true;
        return { plan: content.plan.slice(0, 1), selection: { measure: AnalysisMeasure_Kind.RiskRatio } };
      }),
    ]);
    expect(outcomes.map((o) => o.kind)).toEqual(["stale", "stale"]);
    expect(worked).toBe(false);
    expect(store.getState().notice).toBe(STALE_NOTICE);
    expect(store.content()?.plan).toHaveLength(spec.plan.length + 1);
    expect(fake.state().specs.filter((s) => s.id === spec.id).at(-1)!.selection?.includeDerived).toBe(spec.selection?.includeDerived);
    // A write made after the member saw it applies.
    await store.write({ selection: { includeDerived: true } });
    expect(outcomes.at(-1)!.kind).toBe("saved");
  });

  it("skips a queued write once the page reads another member's revision while the save before it fails on the network", async () => {
    const { fake, api } = setup();
    let fail = () => {};
    const failed = new Promise<never>((_, reject) => (fail = () => reject(new TypeError("Failed to fetch"))));
    const store = new SpecStore({ getAnalysisSpec: (r) => api.getAnalysisSpec(r), createAnalysisSpec: (r) => api.createAnalysisSpec(r), updateAnalysisSpec: () => failed }, TOPIC);
    const outcomes: WriteOutcome[] = [];
    store.onWritten = (outcome) => outcomes.push(outcome);
    const spec = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    store.read({ spec });
    const first = store.write({ question: "Mine" });
    const second = store.write({ selection: { includeDerived: true } });
    const theirs = await api.updateAnalysisSpec({ ...contentOf(spec), topicId: TOPIC, analysisSpecId: "as2", expectedRevision: spec.revision, fromProposal: 0, question: "Theirs" });
    store.read({ spec: theirs });
    fail();

    await expect(first).rejects.toThrow("Failed to fetch");
    expect((await second).kind).toBe("stale");
    expect(store.getState().notice).toBe(STALE_NOTICE);
    expect(outcomes.map((o) => o.kind)).toEqual(["stale"]);
    expect(fake.state().specs.filter((s) => s.id === "as2").at(-1)).toMatchObject({ revision: theirs.revision, question: "Theirs" });
  });

  it("sends nothing for a change that leaves the spec as it is, and applies the next write over the same revision", async () => {
    const { store, api, fake, outcomes } = setup();
    const spec = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    store.read({ spec });
    const revisions = () => fake.state().specs.filter((s) => s.id === "as2").length;
    const before = revisions();
    expect(await store.write({ question: spec.question, selection: { filters: spec.selection!.filters } })).toEqual({ kind: "saved", spec });
    expect(revisions()).toBe(before);
    expect(outcomes).toEqual([]);
    expect((await store.write({ question: "Changed" })).kind).toBe("saved");
    expect(revisions()).toBe(before + 1);
  });

  it("reports the created spec, whose id becomes the address", async () => {
    const { store, outcomes } = setup();
    store.read({ draft: draftFor(RUN, "s001") });
    await store.write({
      selection: {
        outcome: filter("outcome", "toxicity"),
        exposure: filter("exposure", "variant"),
        comparator: filter("comparator", "wild type"),
        measure: AnalysisMeasure_Kind.RiskRatio,
      },
    });
    const [outcome] = outcomes;
    if (outcome?.kind !== "created") throw new Error("expected the spec to be created");
    expect(specTarget(TOPIC, outcome.spec.id, "r")).toEqual({
      to: "/topics/$topicId/topic-workbench/$analysisSpecId",
      params: { topicId: TOPIC, analysisSpecId: outcome.spec.id },
      search: { sandbox: "r" },
    });
  });

  it("updates twice in a row at the revision each write made, with no stale notice", async () => {
    const { store, api } = setup();
    store.read({ spec: await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" }) });
    const [first, second] = await Promise.all([store.write({ question: "One" }), store.write({ question: "Two" })]);
    expect([first.kind, second.kind]).toEqual(["saved", "saved"]);
    expect(store.view()).toMatchObject({ revision: 5, content: { question: "Two" } });
    expect(store.getState().notice).toBeUndefined();
  });

  it("rereads a newer revision written elsewhere, shows it and says the change was not saved", async () => {
    const { store, api } = setup();
    const read = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    store.read({ spec: read });
    await api.updateAnalysisSpec({
      ...contentOf(read),
      topicId: TOPIC,
      analysisSpecId: "as2",
      expectedRevision: read.revision,
      fromProposal: 0,
      question: "Elsewhere",
    });

    const outcome = await store.write({ question: "Mine" });
    expect(outcome.kind).toBe("stale");
    expect(store.getState().notice).toBe(STALE_NOTICE);
    expect(store.view()).toMatchObject({ revision: read.revision + 1, content: { question: "Elsewhere" } });
  });

  it("takes a reread at the revision its own write made, with what the server fills after it", async () => {
    const { store, api } = setup();
    store.read({ spec: await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as1" }) });
    const outcome = await store.write({ question: "Confirmed next" });
    if (outcome.kind !== "saved") throw new Error(`expected saved, got ${outcome.kind}`);
    await api.setAnalysisConfirmation({ topicId: TOPIC, analysisSpecId: "as1", revision: outcome.spec.revision });

    store.read({ spec: await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as1" }) });
    const base = store.base();
    expect(base && "spec" in base ? base.spec.confirmation?.revision : undefined).toBe(outcome.spec.revision);
  });

  it("puts a previewed proposal in view over the spec, and takes it away", async () => {
    const { store, api } = setup();
    store.read({ spec: await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" }) });
    const patch = { selection: { measure: AnalysisMeasure_Kind.RiskRatio } };
    store.preview(patch);
    expect(store.view()).toMatchObject({ proposed: patch, content: { selection: { measure: AnalysisMeasure_Kind.RiskRatio } } });
    store.preview(undefined);
    expect(store.view()?.content.selection?.measure).toBe(AnalysisMeasure_Kind.OddsRatio);
  });
});
