import { AnalysisFilter_Operator, AnalysisMeasure_Kind, UnsignedClient, ApiError } from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { createFake } from "../fake/fake";
import { RUN, TOPIC } from "../fake/fixtures";
import { fakeFetch } from "../fake/serve";
import { contentOf, draftFor, missingParts, type SpecPatch } from "./model";
import { writeFailure, writeSpec } from "./write";

const setup = () => {
  const fake = createFake();
  return { fake, api: new UnsignedClient({ baseUrl: "", fetch: fakeFetch(fake) }) };
};

const filter = (field: string, value: string) => ({ field, operator: AnalysisFilter_Operator.In, values: [value], acts: [] });

const clauses: SpecPatch["selection"][] = [
  { outcome: filter("outcome", "toxicity") },
  { exposure: filter("exposure", "variant") },
  { comparator: filter("comparator", "wild type") },
  { measure: AnalysisMeasure_Kind.RiskRatio },
];

describe("writing the spec", () => {
  it("creates a new exploration as revision 1 with no clause set and an unspecified measure", async () => {
    const { api, fake } = setup();
    const specsBefore = fake.state().specs.length;
    const created = await api.createAnalysisSpec({ topicId: TOPIC, ...draftFor(RUN, "s001") });
    expect(created.revision).toBe(1);
    expect(created.selection).toMatchObject({ runId: RUN, schemaVersion: "s001", measure: AnalysisMeasure_Kind.Unspecified });
    expect(created.selection?.outcome).toBeUndefined();
    expect(fake.state().specs).toHaveLength(specsBefore + 1);
  });

  it("writes each clause of a new exploration as the next revision", async () => {
    const { api } = setup();
    let spec = await api.createAnalysisSpec({ topicId: TOPIC, ...draftFor(RUN, "s001") });
    for (const selection of clauses) {
      const outcome = await writeSpec(api, TOPIC, spec, { selection });
      if (outcome.kind !== "saved") throw new Error(`expected saved, got ${outcome.kind}`);
      spec = outcome.spec;
    }
    expect(spec.revision).toBe(5);
    expect(missingParts(contentOf(spec))).toEqual([]);
  });

  it("sends fromProposal 0 on an update", async () => {
    const { api } = setup();
    const spec = await api.createAnalysisSpec({ topicId: TOPIC, ...draftFor(RUN, "s001") });
    const update = vi.spyOn(api, "updateAnalysisSpec");
    await writeSpec(api, TOPIC, spec, { question: "Q" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ fromProposal: 0 }));
  });

  it("sends the seq of the proposal it applies as fromProposal, and a seq naming no proposal is refused 422 invalid_content", async () => {
    const { api } = setup();
    const spec = await api.createAnalysisSpec({ topicId: TOPIC, ...draftFor(RUN, "s001") });
    const update = vi.spyOn(api, "updateAnalysisSpec");
    await expect(writeSpec(api, TOPIC, spec, { question: "Q" }, 7)).rejects.toMatchObject({ status: 422, failure: { code: "invalid_content" } });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ fromProposal: 7 }));
  });

  it("updates by patch at the revision it read, keeping what the patch leaves", async () => {
    const { api } = setup();
    const spec = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    const outcome = await writeSpec(api, TOPIC, spec, { selection: { measure: AnalysisMeasure_Kind.RiskRatio } });
    if (outcome.kind !== "saved") throw new Error(`expected saved, got ${outcome.kind}`);
    expect(outcome.spec.revision).toBe(spec.revision + 1);
    expect(outcome.spec.selection?.measure).toBe(AnalysisMeasure_Kind.RiskRatio);
    expect(outcome.spec.selection?.outcome).toEqual(spec.selection?.outcome);
    expect(outcome.spec.plan).toEqual(spec.plan);
  });

  it("rereads the latest revision on a 409 stale_revision, saving nothing", async () => {
    const { api, fake } = setup();
    const read = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    await writeSpec(api, TOPIC, read, { question: "Written elsewhere first" });
    const written = fake.state().specs.length;

    const outcome = await writeSpec(api, TOPIC, read, { question: "Mine" });
    if (outcome.kind !== "stale") throw new Error(`expected stale, got ${outcome.kind}`);
    expect([outcome.latest.revision, outcome.latest.question]).toEqual([read.revision + 1, "Written elsewhere first"]);
    expect(fake.state().specs).toHaveLength(written);
  });

  it("throws any other failure", async () => {
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake({ unavailable: true })) });
    const spec = await setup().api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as1" });
    await expect(writeSpec(api, TOPIC, spec, { question: "x" })).rejects.toMatchObject({ status: 501 });
  });
});

describe("what a failed write says", () => {
  it("ends in one full stop, whether or not the server's message ends in one", () => {
    const refused = (message: string) => writeFailure(new ApiError("POST", "/x", 422, JSON.stringify({ error: message, code: "invalid_content" })));
    expect(refused("A value is not in the vocabulary.")).toBe("The change was not saved: A value is not in the vocabulary.");
    expect(refused("A value is not in the vocabulary")).toBe("The change was not saved: A value is not in the vocabulary.");
    expect(writeFailure(new Error("down"))).toBe("The change was not saved: the write failed.");
    expect(writeFailure(new Error("down"), "The exploration was not created")).toBe("The exploration was not created: the write failed.");
  });
});
