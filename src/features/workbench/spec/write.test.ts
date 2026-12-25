import { AnalysisFilter_Operator, AnalysisMeasure_Kind, UnsignedClient, ApiError } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { createFake } from "../fake/fake";
import { RUN, TOPIC } from "../fake/fixtures";
import { fakeFetch } from "../fake/serve";
import { draftFor, type SpecPatch } from "./model";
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
  it("holds a new exploration until its selection is complete, then creates revision 1", async () => {
    const { api, fake } = setup();
    const specsBefore = fake.state().specs.length;
    let draft = draftFor(RUN, "s001");
    for (const selection of clauses.slice(0, -1)) {
      const outcome = await writeSpec(api, TOPIC, { draft }, { selection });
      if (outcome.kind !== "held") throw new Error(`expected held, got ${outcome.kind}`);
      draft = outcome.draft;
    }
    expect(fake.state().specs).toHaveLength(specsBefore);

    const created = await writeSpec(api, TOPIC, { draft }, { selection: clauses.at(-1) });
    if (created.kind !== "created") throw new Error(`expected created, got ${created.kind}`);
    expect(created.spec.revision).toBe(1);
    expect(created.spec.selection).toMatchObject({ runId: RUN, schemaVersion: "s001", measure: AnalysisMeasure_Kind.RiskRatio });
    expect(fake.state().specs).toHaveLength(specsBefore + 1);
  });

  it("updates by patch at the revision it read, keeping what the patch leaves", async () => {
    const { api } = setup();
    const spec = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    const outcome = await writeSpec(api, TOPIC, { spec }, { selection: { measure: AnalysisMeasure_Kind.RiskRatio } });
    if (outcome.kind !== "saved") throw new Error(`expected saved, got ${outcome.kind}`);
    expect(outcome.spec.revision).toBe(spec.revision + 1);
    expect(outcome.spec.selection?.measure).toBe(AnalysisMeasure_Kind.RiskRatio);
    expect(outcome.spec.selection?.outcome).toEqual(spec.selection?.outcome);
    expect(outcome.spec.plan).toEqual(spec.plan);
  });

  it("sends no fromProposal, which servers before library-api 0.67 refuse", async () => {
    const served = fakeFetch(createFake());
    const sent: unknown[] = [];
    const api = new UnsignedClient({
      baseUrl: "",
      fetch: (input, init) => {
        if (init?.method === "POST") sent.push(JSON.parse(String(init.body)));
        return served(input, init);
      },
    });
    const spec = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    await writeSpec(api, TOPIC, { spec }, { question: "Mine" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty("fromProposal");
  });

  it("rereads the latest revision on a 409 stale_revision, saving nothing", async () => {
    const { api, fake } = setup();
    const read = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    await writeSpec(api, TOPIC, { spec: read }, { question: "Written elsewhere first" });
    const written = fake.state().specs.length;

    const outcome = await writeSpec(api, TOPIC, { spec: read }, { question: "Mine" });
    if (outcome.kind !== "stale") throw new Error(`expected stale, got ${outcome.kind}`);
    expect([outcome.latest.revision, outcome.latest.question]).toEqual([read.revision + 1, "Written elsewhere first"]);
    expect(fake.state().specs).toHaveLength(written);
  });

  it("throws any other failure", async () => {
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake({ unavailable: true })) });
    const spec = await setup().api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as1" });
    await expect(writeSpec(api, TOPIC, { spec }, { question: "x" })).rejects.toMatchObject({ status: 501 });
  });
});

describe("what a failed write says", () => {
  it("ends in one full stop, whether or not the server's message ends in one", () => {
    const refused = (message: string) => writeFailure(new ApiError("POST", "/x", 422, JSON.stringify({ error: message, code: "invalid_content" })));
    expect(refused("A value is not in the vocabulary.")).toBe("The change was not saved: A value is not in the vocabulary.");
    expect(refused("A value is not in the vocabulary")).toBe("The change was not saved: A value is not in the vocabulary.");
    expect(writeFailure(new Error("down"))).toBe("The change was not saved: the write failed.");
  });
});
