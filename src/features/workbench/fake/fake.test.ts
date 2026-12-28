import {
  Analysis_Status,
  AnalysisDrop_Reason,
  AnalysisChatMessage_Role,
  AnalysisFilter_Operator,
  AnalysisMeasure_Kind,
  PaperFilter_Paper_Outcome,
  AnalysisSandbox_Kind,
  ApiError,
  Client,
  UnsignedClient,
  type AnalysisStep,
} from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { SPEC, studiesFixture } from "../studies/fixtures";
import { createFake, type FakeOptions } from "./fake";
import * as fixtures from "./fixtures";
import { FixtureBuilder, TOPIC } from "./fixtures";
import { contentOf, draftFor } from "../spec/model";
import { previewOf } from "./preview";
import { fakeFetch } from "./serve";
import { yourDataFixture } from "../your-data/fixtures";

const client = (options?: FakeOptions) =>
  new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake(options)) });

const failure = async (call: Promise<unknown>) => {
  const error = await call.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};

describe("the Analysis fake", () => {
  it("lists each spec at its latest revision, with its confirmation", async () => {
    const specs = await client().listAnalysisSpecs({ topicId: TOPIC });
    expect(specs.map((s) => [s.id, s.revision, s.confirmation?.revision])).toEqual([
      ["as1", 1, undefined],
      ["as2", 3, 3],
      ["as3", 1, 1],
    ]);
  });

  it("reads an earlier revision, unconfirmed, and 404s an unknown spec", async () => {
    const api = client();
    const earlier = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2", revision: 1 });
    expect([earlier.revision, earlier.confirmation]).toEqual([1, undefined]);
    expect((await failure(api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "nope" }))).status).toBe(404);
  });

  it("serves every state of an analysis", async () => {
    const analyses = await client().listAnalyses({ topicId: TOPIC });
    expect(analyses.map((a) => [a.id, a.status, a.findings.map((f) => f.kind)])).toEqual([
      ["an1", Analysis_Status.Complete, ["PooledEstimate", "Heterogeneity", "Table", "Narrative"]],
      ["an2", Analysis_Status.Failed, []],
      ["an3", Analysis_Status.Running, []],
      ["an4", Analysis_Status.Complete, ["NotPoolable"]],
    ]);
    expect(analyses[1]!.error).not.toBe("");
  });

  it("answers an update at a stale revision 409 stale_revision, and a current one with the next revision", async () => {
    const api = client();
    const spec = (await api.listAnalysisSpecs({ topicId: TOPIC })).find((s) => s.id === "as2")!;
    const update = (expectedRevision: number) =>
      api.updateAnalysisSpec({ ...spec, topicId: TOPIC, analysisSpecId: "as2", expectedRevision });
    const refused = await failure(update(2));
    expect([refused.status, refused.failure?.code]).toEqual([409, "stale_revision"]);
    expect((await update(3)).revision).toBe(4);
    expect((await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" })).confirmation).toBeUndefined();
  });

  it("confirms the latest revision only, and starts an analysis only from a confirmed one", async () => {
    const api = client();
    const start = (specRevision: number) =>
      api.createAnalysis({ topicId: TOPIC, analysisSpecId: "as1", specRevision, sandbox: AnalysisSandbox_Kind.StatsR });
    expect((await failure(start(1))).failure?.code).toBe("unconfirmed");
    expect((await failure(api.setAnalysisConfirmation({ topicId: TOPIC, analysisSpecId: "as1", revision: 2 }))).status).toBe(409);
    await api.setAnalysisConfirmation({ topicId: TOPIC, analysisSpecId: "as1", revision: 1 });
    const started = await start(1);
    expect([started.status, started.sandbox]).toEqual([Analysis_Status.Running, AnalysisSandbox_Kind.StatsR]);
    expect((await api.listAnalyses({ topicId: TOPIC })).map((a) => a.id)).toContain(started.id);
  });

  it("creates a spec with nothing set, refuses its confirmation 422 incomplete, and confirms once an update sets all four", async () => {
    const api = client();
    const created = await api.createAnalysisSpec({ topicId: TOPIC, ...draftFor(fixtures.RUN, "s001") });
    expect(created.revision).toBe(1);
    expect(created.fromProposal).toBe(0);
    expect(await failure(api.setAnalysisConfirmation({ topicId: TOPIC, analysisSpecId: created.id, revision: 1 }))).toMatchObject({ status: 422, failure: { code: "incomplete" } });

    const filter = (field: string) => ({ field, operator: AnalysisFilter_Operator.In, values: ["a"], acts: [] });
    const set = await api.updateAnalysisSpec({
      ...contentOf(created),
      topicId: TOPIC,
      analysisSpecId: created.id,
      expectedRevision: 1,
      fromProposal: 0,
      selection: { ...created.selection!, outcome: filter("o"), exposure: filter("e"), comparator: filter("c"), measure: AnalysisMeasure_Kind.OddsRatio },
    });
    expect((await api.setAnalysisConfirmation({ topicId: TOPIC, analysisSpecId: created.id, revision: set.revision })).revision).toBe(2);
  });

  it("answers a stale confirm of an incomplete revision 409", async () => {
    const api = client();
    const created = await api.createAnalysisSpec({ topicId: TOPIC, ...draftFor(fixtures.RUN, "s001") });
    expect(await failure(api.setAnalysisConfirmation({ topicId: TOPIC, analysisSpecId: created.id, revision: 7 }))).toMatchObject({ status: 409, failure: { code: "stale_revision" } });
  });

  it("drops no row as having no effect where its fixture names no effect fields", async () => {
    const fixture = studiesFixture();
    const fake = createFake({ fixture: { ...fixture, effects: undefined } });
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(fake) });
    const spec = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: SPEC });
    const dropped = previewOf(spec, fake.state().results).inclusion?.dropped ?? [];
    expect(dropped.map((d) => d.reason)).not.toContain(AnalysisDrop_Reason.NoEffect);
    expect((previewOf(spec, fake.state().results, fixture.effects).inclusion?.dropped ?? []).map((d) => d.reason)).toContain(AnalysisDrop_Reason.NoEffect);
  });

  it("previews a written revision from its own content", async () => {
    const fake = createFake({ fixture: studiesFixture() });
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(fake) });
    const spec = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: SPEC });
    expect(previewOf(spec, fake.state().results, studiesFixture().effects)).toEqual(spec.preview);
    const left = { paperId: "p5", why: "", acts: [] };
    const written = await api.updateAnalysisSpec({
      ...spec,
      topicId: TOPIC,
      analysisSpecId: SPEC,
      expectedRevision: 1,
      comparability: { ...spec.comparability!, exclusions: [...spec.comparability!.exclusions, left] },
    });
    expect(written.preview?.inclusion?.studies).toBe(2);
    expect(written.preview?.inclusion?.dropped).toContainEqual({ paperId: "p5", rowId: "p5-0", reason: AnalysisDrop_Reason.Excluded });
  });

  it("finishes the latest running analysis in the state asked, pooling its revision's studies", async () => {
    const fake = createFake({ fixture: studiesFixture() });
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(fake) });
    await api.setAnalysisConfirmation({ topicId: TOPIC, analysisSpecId: SPEC, revision: 1 });
    const started = await api.createAnalysis({ topicId: TOPIC, analysisSpecId: SPEC, specRevision: 1, sandbox: AnalysisSandbox_Kind.StatsPython });
    expect(() => fake.finish("Complete", { id: "nope" })).toThrow();
    fake.finish("Complete");
    const read = await api.getAnalysis({ topicId: TOPIC, analysisId: started.id });
    expect(read.status).toBe(Analysis_Status.Complete);
    expect(read.findings[0]?.pooledEstimate?.rows.map((r) => r.paperId)).toEqual(["p1", "p2", "p5"]);
  });

  it("answers every route 501 when unavailable", async () => {
    const error = await failure(client({ unavailable: true }).listAnalysisSpecs({ topicId: TOPIC }));
    expect([error.status, error.failure?.code]).toEqual([501, "unimplemented"]);
  });

  it("lists a sent message at once, and the agent's replies to it on the read after", async () => {
    const fixture = new FixtureBuilder().spec("as1", { sandbox: AnalysisSandbox_Kind.StatsPython }).build();
    const api = client({ fixture, replies: [[{ text: "Three can." }]] });
    const at = { topicId: TOPIC, analysisSpecId: "as1" };
    const sent = await api.sendAnalysisChatMessage({ ...at, text: "Which pool?" });
    expect([sent.seq, sent.role, sent.userId]).toEqual([1, AnalysisChatMessage_Role.Member, "u1"]);
    const read = await api.listAnalysisChatMessages(at);
    expect(read.map((m) => [m.seq, m.role, m.text])).toEqual([
      [1, AnalysisChatMessage_Role.Member, "Which pool?"],
      [2, AnalysisChatMessage_Role.Agent, "Three can."],
    ]);
    expect(await api.listAnalysisChatMessages({ ...at, after: 2 })).toEqual([]);

    const spec = (await api.getAnalysisSpec(at))!;
    for (const sandbox of [AnalysisSandbox_Kind.StatsR, AnalysisSandbox_Kind.Unspecified]) {
      const moved = await failure(api.updateAnalysisSpec({ ...at, ...spec, expectedRevision: spec.revision, sandbox }));
      expect([moved.status, moved.failure?.code]).toEqual([409, "sandbox_changed"]);
    }
  });

  it("fills an update's changes against the revision before it, records the proposal it names, and refuses one naming none 422 invalid_content", async () => {
    const fixture = new FixtureBuilder().spec("as1", { sandbox: AnalysisSandbox_Kind.StatsPython }).build();
    const spec = fixture.specs[0]!;
    const proposal = fixtures.proposalOver(spec, { question: "Another question" });
    const api = client({ fixture, replies: [[{ text: "Rename it.", proposal }]] });
    const at = { topicId: TOPIC, analysisSpecId: "as1" };
    await api.sendAnalysisChatMessage({ ...at, text: "Rename it?" });
    await api.listAnalysisChatMessages(at);
    const update = { ...at, ...contentOf(spec), expectedRevision: 1, question: "Another question" };

    expect(await failure(api.updateAnalysisSpec({ ...update, fromProposal: 1 }))).toMatchObject({ status: 422, failure: { code: "invalid_content" } });
    expect(await failure(api.updateAnalysisSpec({ ...update, fromProposal: 9 }))).toMatchObject({ status: 422, failure: { code: "invalid_content" } });
    const saved = await api.updateAnalysisSpec({ ...update, fromProposal: 2 });
    expect([saved.revision, saved.fromProposal]).toEqual([2, 2]);
    expect(saved.changes.map((c) => c.part)).toEqual(["Question"]);
    const own = await api.updateAnalysisSpec({ ...at, ...contentOf(saved), expectedRevision: 2, question: "Mine", fromProposal: 0 });
    expect([own.fromProposal, own.changes.map((c) => c.part)]).toEqual([0, ["Question"]]);
  });

  it("refuses a send to a spec naming no sandbox", async () => {
    const error = await failure(client().sendAnalysisChatMessage({ topicId: TOPIC, analysisSpecId: "as1", text: "Hello" }));
    expect([error.status, error.failure?.code]).toEqual([409, "sandbox_required"]);
  });

  it("builds a fixture from its builder, each earlier revision held, and confirms the revision an analysis names", () => {
    const { specs, analyses } = new FixtureBuilder()
      .spec("a", { revision: 3 })
      .analysis("x", "a", "Complete", { specRevision: 2 })
      .build();
    expect(specs.map((s) => [s.revision, s.confirmation?.revision])).toEqual([[1, undefined], [2, 2], [3, undefined]]);
    expect(analyses[0]!.specRevision).toBe(2);
  });
});

describe("the Run routes", () => {
  it("lists the topic's runs, and reads one", async () => {
    const api = client();
    expect((await api.listRuns({ topicId: TOPIC })).map((r) => r.id)).toEqual(["run-1", "run-2"]);
    const run = await api.getRun({ topicId: TOPIC, runId: "run-1" });
    expect(run.papers.map((p) => p.outcome)).toEqual(["Extracted", "Extracted", "Extracted", "Extracted", "Failed"]);
    expect(run.frames[0]!.entities[0]!.fields.map((f) => f.name)).toEqual(["outcome", "exposure", "comparator"]);
    expect((await failure(api.getRun({ topicId: TOPIC, runId: "nope" }))).status).toBe(404);
  });

  it("lists a run's results with their rows, one paper's on request, and reads one whole", async () => {
    const api = new Client({ baseUrl: "", fetch: fakeFetch(createFake()) });
    const summaries = await api.unsigned.listResults({ topicId: TOPIC, runId: "run-1" });
    expect(summaries.map((s) => [s.paperId, s.rows])).toEqual([["paper-1", 2], ["paper-2", 2], ["paper-3", 3], ["paper-4", 2]]);
    expect(await api.unsigned.listResults({ topicId: TOPIC, runId: "run-1", paperId: "paper-3" })).toHaveLength(1);
    const result = await api.unsigned.getResult({ topicId: TOPIC, runId: "run-1", resultId: summaries[2]!.id });
    expect([result.rows.length, result.rows[0]!.cells.map((c) => c.field)]).toEqual([3, ["outcome", "exposure", "comparator"]]);
  });

  it("lists a run's vocabularies, one by name on request", async () => {
    const api = client();
    expect((await api.listVocabularies({ topicId: TOPIC, runId: "run-1" })).map((v) => v.name)).toEqual(["finding.outcome"]);
    expect(await api.listVocabularies({ topicId: TOPIC, runId: "run-1", name: "other" })).toEqual([]);
    expect(await api.listVocabularies({ topicId: TOPIC, runId: "run-2" })).toEqual([]);
  });

  it("answers 501 unimplemented when unavailable", async () => {
    const error = await failure(client({ unavailable: true }).listRuns({ topicId: TOPIC }));
    expect([error.status, error.failure?.code]).toEqual([501, "unimplemented"]);
  });
});

describe("the paper filter preview", () => {
  const fixture = yourDataFixture();
  const filter = (field: string, values: string[], operator = AnalysisFilter_Operator.In) => ({ field, operator, values, acts: [] });
  const preview = (filters: ReturnType<typeof filter>[], options: FakeOptions = {}, at: { runId?: string; schemaVersion?: string } = {}) => {
    const fake = createFake({ fixture, ...options });
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(fake) });
    return { fake, call: api.previewPaperFilter({ topicId: TOPIC, runId: at.runId ?? "run-1", schemaVersion: at.schemaVersion ?? "s001", filters }) };
  };
  const outcomes = async (filters: ReturnType<typeof filter>[]) =>
    Object.fromEntries((await preview(filters).call).papers.map((paper) => [paper.paperId, [paper.outcome, paper.droppedBy]]));

  it("names each paper the run holds, a paper with no row at the schema version NoResult", async () => {
    expect(await outcomes([])).toEqual({
      "paper-1": [PaperFilter_Paper_Outcome.Kept, []],
      "paper-2": [PaperFilter_Paper_Outcome.Kept, []],
      "paper-3": [PaperFilter_Paper_Outcome.Kept, []],
      "paper-0": [PaperFilter_Paper_Outcome.NoResult, []],
    });
  });

  it("keeps a paper with the rows every filter keeps, and names a filter that keeps none of a paper's rows", async () => {
    const kept = await preview([filter("setting", ["inpatient"]), filter("outcome", ["toxicity"])]).call;
    expect(kept.papers.find((paper) => paper.paperId === "paper-1")).toMatchObject({ outcome: PaperFilter_Paper_Outcome.Kept, rowIds: ["paper-1-0", "paper-1-1"] });
    expect(await outcomes([filter("setting", ["inpatient"]), filter("region", ["US"]), filter("outcome", ["survival"])])).toMatchObject({
      "paper-1": [PaperFilter_Paper_Outcome.Filtered, ["region", "outcome"]],
      "paper-2": [PaperFilter_Paper_Outcome.Filtered, ["setting", "region", "outcome"]],
    });
  });

  it("answers NoRow where each filter keeps some row of a paper and no one row passes them all", async () => {
    expect(await outcomes([filter("region", ["EU"]), filter("outcome", ["response"])])).toMatchObject({ "paper-1": [PaperFilter_Paper_Outcome.NoRow, []] });
  });

  it("counts a not-in filter by the rows that do not hold the value", async () => {
    expect(await outcomes([filter("setting", ["inpatient"], AnalysisFilter_Operator.NotIn)])).toMatchObject({
      "paper-1": [PaperFilter_Paper_Outcome.Filtered, ["setting"]],
      "paper-2": [PaperFilter_Paper_Outcome.Kept, []],
    });
  });

  it("refuses 400 paper_filter_invalid for an unset operator, an empty list of values or a field twice", async () => {
    for (const filters of [[filter("setting", ["inpatient"], AnalysisFilter_Operator.Unspecified)], [filter("setting", [])], [filter("setting", ["inpatient"]), filter("setting", ["outpatient"])]]) {
      const error = await failure(preview(filters).call);
      expect([error.status, error.failure?.code]).toEqual([400, "paper_filter_invalid"]);
    }
  });

  it("refuses 422 invalid_content for a run, schema version, field or value the fixture lacks", async () => {
    for (const [filters, at] of [
      [[], { runId: "run-9" }],
      [[], { schemaVersion: "s009" }],
      [[filter("nowhere", ["a"])], {}],
      [[filter("setting", ["on the moon"])], {}],
    ] as const) {
      const error = await failure(preview([...filters], {}, at).call);
      expect([error.status, error.failure?.code]).toEqual([422, "invalid_content"]);
    }
  });

  it("records each body posted, a refused one too, and answers 501 for this route alone when unpreviewed", async () => {
    const { fake, call } = preview([filter("setting", ["inpatient"])]);
    await call;
    expect(fake.state().previews).toEqual([{ topicId: TOPIC, runId: "run-1", schemaVersion: "s001", filters: [filter("setting", ["inpatient"])] }]);
    const unpreviewed = preview([filter("setting", ["inpatient"])], { unpreviewed: true });
    expect((await failure(unpreviewed.call)).failure?.code).toBe("unimplemented");
    expect(unpreviewed.fake.state().previews).toEqual([]);
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake({ fixture, unpreviewed: true })) });
    expect(await api.listAnalysisSpecs({ topicId: TOPIC })).not.toEqual([]);
  });
});

describe("the fixtures' plans", () => {
  const plans = Object.entries(fixtures).filter((entry): entry is [string, AnalysisStep[]] => entry[0].endsWith("_PLAN"));
  const param = (s: AnalysisStep, name: string) => s.params.find((p) => p.name === name)?.value;

  it("are ones the stats library accepts: each step read comes before its reader, and no not_poolable follows a pool of the effect sizes it marks", () => {
    expect(plans.map(([name]) => name)).toEqual(["TWO_ESTIMATES_PLAN", "LEFT_OUT_PLAN", "LEFT_OUT_TWICE_PLAN"]);
    for (const [name, plan] of plans) {
      const steps = plan.map((s) => s.step);
      plan.forEach((s, i) => {
        for (const { value } of s.params.filter((p) => steps.includes(p.value))) expect(steps.indexOf(value), `${name}: ${s.step} reads ${value}`).toBeLessThan(i);
        const pooled = plan.slice(0, i).some((p) => p.call === "pool" && param(p, "effect_sizes") === param(s, "effect_sizes"));
        expect(s.call === "not_poolable" && pooled, `${name}: ${s.step} marks effect sizes already pooled`).toBe(false);
      });
    }
  });
});
