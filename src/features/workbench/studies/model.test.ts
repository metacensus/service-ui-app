import { AnalysisDrop_Reason, AnalysisSpec_Change_Kind, AnalysisSpec_Part, Value_Kind, type AnalysisSpec_Change, type RunFrame_Computed } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { describe, expect, it } from "vitest";
import { termsOf } from "@/features/extraction";
import { SPEC as COUNTS, armKey, derivedCountsFixture } from "../your-data/derivedFixtures";
import { AGENT, EFFECT, MEMBER, SPEC, studiesFixture } from "./fixtures";
import {
  agentChoices,
  armFields,
  armHeader,
  armsOf,
  countText,
  dataRows,
  modeIn,
  isAgentAct,
  leaveOut,
  putBack,
  remaining,
  studyRows,
} from "./model";

const fixture = studiesFixture();
const terms = termsOf(fixture.runs[0], fixture.vocabularies);
const spec = fixture.specs.find((s) => s.id === SPEC)!;
const run = fixture.runs[0];
const results = new Map(fixture.results.map((r) => [r.paperId, r]));
const known = { comparability: spec.comparability, inclusion: spec.preview?.inclusion };
const rows = studyRows(spec.comparability, known, results);
const row = (paperId: string) => rows.find((r) => r.paperId === paperId)!;

describe("the study rows", () => {
  it("holds one row per study, exclusion and dropped paper", () => {
    expect(rows.map((r) => [r.paperId, r.state])).toEqual([
      ["p1", "used"],
      ["p2", "used"],
      ["p3", "left out"],
      ["p5", "used"],
      ["p4", "not used"],
    ]);
  });

  it("gives a left-out study its reason, and a paper not used the reason of its drop", () => {
    expect(row("p3").reason).toBe("Reports the same patients as the second study.");
    expect(row("p4").reason).toBe("It holds no effect with its interval or counts");
    expect(row("p1").reason).toBe("");
  });

  it("flags an agent's choice with its why, and no member's", () => {
    expect(row("p1")).toMatchObject({ agent: true, why: "The larger of the paper's two rows." });
    expect(row("p3")).toMatchObject({ agent: true });
    expect(row("p2").agent).toBe(false);
    expect(agentChoices(rows, spec.comparability)).toBe(4);
    expect(isAgentAct(MEMBER)).toBe(false);
    expect(isAgentAct(AGENT)).toBe(true);
  });

  it("lists a counts study's exposed and comparator rows with their arms, once each though a drop names one", () => {
    const counts = derivedCountsFixture({ mode: "stated" });
    const countsSpec = counts.specs.find((s) => s.id === COUNTS)!;
    const byPaper = new Map(counts.results.map((r) => [r.paperId, r]));
    const drops = [{ paperId: "p1", rowId: armKey("p1", "exposed"), reason: AnalysisDrop_Reason.Excluded }];
    const listed = studyRows(countsSpec.comparability, { comparability: countsSpec.comparability, inclusion: { papers: 1, candidates: 2, studies: 0, dropped: drops } }, byPaper);
    const p1 = listed.find((r) => r.paperId === "p1")!;
    expect(p1.candidates.map((c) => [c.rowId, c.arm, c.used])).toEqual([
      [armKey("p1", "exposed"), "exposure", true],
      [armKey("p1", "unexposed"), "comparator", true],
    ]);
    const counted = { events: "n_events", total: "n_total" };
    const arms = armsOf(p1);
    expect(countText(arms.exposure, counted, terms)).toBe("12 of 80");
    expect(countText(arms.comparator, counted, terms)).toBe("7 of 80");
    expect(countText(arms.exposure, { events: "n_events", total: "missing" }, terms)).toBe("missing");
    expect(countText(undefined, counted, terms)).toBe("missing");
  });

  it("describes how a field is obtained only from the frame of the result's version", () => {
    expect(modeIn(run, terms, EFFECT, "s001")).toBe("Printed in the paper, checked by a rule");
    expect(modeIn(run, terms, EFFECT, "s001", "finding")).toBe("Printed in the paper, checked by a rule");
    expect(modeIn(run, terms, EFFECT, "s001", "other_entity")).toBe("");
    expect(modeIn(run, terms, EFFECT, "other")).toBe("");
    expect(modeIn(run, terms, "no_such_field", "s001")).toBe("");
  });

  it("words a field the frame derives as the run computing it, and any other by its mode", () => {
    const wording = (mode: string, computed?: RunFrame_Computed) => {
      const counts = derivedCountsFixture({ mode });
      const [base] = counts.runs;
      const frames = base.frames.map((frame) => ({
        ...frame,
        entities: frame.entities.map((entity) => ({ ...entity, fields: entity.fields.map((f) => (f.name === "n_events" && computed ? { ...f, computed } : f)) })),
      }));
      const withComputed = { ...base, frames };
      return modeIn(withComputed, termsOf(withComputed, counts.vocabularies), "n_events", "s001");
    };
    expect(wording("computed")).toBe("Derived by a rule");
    expect(wording("read")).toBe("Derived by a rule");
    expect(wording("stated", { fromField: "n_total", via: "sum" })).toBe("Derived by a rule");
    expect(wording("stated")).toBe("Printed in the paper, checked by a rule");
    expect(wording("free")).toBe("Reported, not yet checked by a rule");
  });

  it("lists the row standing for a study and each candidate not used with its reason", () => {
    expect(row("p1").candidates.map((c) => [c.rowId, c.used, c.reason])).toEqual([
      ["p1-0", true, undefined],
      ["p1-1", false, "NotPicked"],
    ]);
    expect(row("p3").candidates.map((c) => [c.rowId, c.used])).toEqual([["p3-0", false]]);
  });

  it("shows a previewed proposal's state for a study, keyed by its paper", () => {
    const proposed: AnalysisSpec_Change[] = [
      { part: AnalysisSpec_Part.Exclusion, key: "p3", kind: AnalysisSpec_Change_Kind.Removed },
      { part: AnalysisSpec_Part.Study, key: "p4", kind: AnalysisSpec_Change_Kind.Added },
    ];
    const marked = studyRows(spec.comparability, known, results, proposed);
    expect(marked.find((r) => r.paperId === "p3")?.proposed).toBe("Proposed: put back");
    expect(marked.find((r) => r.paperId === "p4")?.proposed).toBe("Proposed: used");
    expect(marked.find((r) => r.paperId === "p1")?.proposed).toBeUndefined();
  });

  it("says what the saved revision held for a study a proposal changes: its state, or the row or reason replaced", () => {
    const changed = AnalysisSpec_Change_Kind.Changed;
    const marked = studyRows(spec.comparability, known, results, [
      { part: AnalysisSpec_Part.Study, key: "p4", kind: AnalysisSpec_Change_Kind.Added },
      { part: AnalysisSpec_Part.Study, key: "p1", kind: changed },
    ]);
    expect(marked.find((r) => r.paperId === "p4")?.was).toBe("not used");
    expect(marked.find((r) => r.paperId === "p1")?.was).toBe("row p1-0");
    expect(marked.find((r) => r.paperId === "p2")?.was).toBeUndefined();
    const reason = studyRows(spec.comparability, known, results, [{ part: AnalysisSpec_Part.Exclusion, key: "p3", kind: changed }]);
    expect(reason.find((r) => r.paperId === "p3")?.was).toBe("Reports the same patients as the second study.");
    const unexplained = { ...spec.comparability!, exclusions: [{ ...spec.comparability!.exclusions[0]!, why: "" }] };
    const bare = studyRows(spec.comparability, { ...known, comparability: unexplained }, results, [
      { part: AnalysisSpec_Part.Exclusion, key: "p3", kind: changed },
    ]);
    expect(bare.find((r) => r.paperId === "p3")?.was).toBe("Left out");
    const putBack = studyRows(spec.comparability, known, results, [{ part: AnalysisSpec_Part.Exclusion, key: "p3", kind: AnalysisSpec_Change_Kind.Removed }]);
    expect(putBack.find((r) => r.paperId === "p3")?.was).toBe("left out");
  });
});

describe("leaving out and putting back", () => {
  it("adds an exclusion produced by the member, once, and removes it", () => {
    const out = leaveOut(spec.comparability!.exclusions, "p5", "u1", new Date("2026-05-01T00:00:00Z"));
    expect(out.map((e) => e.paperId)).toEqual(["p3", "p5"]);
    expect(out[1]!.acts[0]).toMatchObject({ producer: { userId: "u1" }, time: "2026-05-01T00:00:00.000Z" });
    expect(leaveOut(out, "p5", "u1")).toHaveLength(2);
    expect(putBack(out, "p5").map((e) => e.paperId)).toEqual(["p3"]);
  });
});

describe("the studies that remain", () => {
  const comparability = spec.comparability!;
  const papers = (over: Partial<typeof comparability>) => remaining({ ...comparability, ...over }).map((study) => study.paperId);

  it("are those the spec names, without one left out or dropped for an overlap", () => {
    expect(papers({})).toEqual(["p1", "p2", "p5"]);
    expect(papers({ exclusions: [] })).toEqual(["p1", "p2", "p5"]);
    expect(papers({ overlaps: [] })).toEqual(["p1", "p2", "p5"]);
    expect(papers({ exclusions: [], overlaps: [] })).toEqual(["p1", "p2", "p3", "p5"]);
  });

  it("are none when the spec names none, or leaves every one out", () => {
    expect(papers({ studies: [] })).toEqual([]);
    expect(papers({ exclusions: comparability.studies.map(({ paperId }) => ({ paperId, why: "", acts: [] })) })).toEqual([]);
  });
});

describe("the table the model runs on", () => {
  const counts = derivedCountsFixture({ mode: "stated" });
  const countsSpec = counts.specs.find((s) => s.id === COUNTS)!;
  const byPaper = new Map(counts.results.map((r) => [r.paperId, r]));
  const wanted = { events: "n_events", total: "n_total" };
  const studies = countsSpec.comparability!.studies;

  it("holds a row per study in the studies' order, each arm's events and total and its two row ids", () => {
    const table = dataRows(studies, byPaper, wanted, runTerms({}));
    expect(table.map((r) => r.paperId)).toEqual(studies.map((s) => s.paperId));
    expect(table[0]).toMatchObject({
      exposed: { rowId: armKey("p1", "exposed"), events: "12", total: "80" },
      comparator: { rowId: armKey("p1", "unexposed"), events: "7", total: "80" },
    });
  });

  it("leaves a count the page does not hold undefined, never 0, and keeps the study's row ids", () => {
    const [first] = dataRows(studies, new Map(), wanted, runTerms({}));
    expect(first!.exposed).toEqual({ rowId: armKey("p1", "exposed"), events: undefined, total: undefined });
  });

  it("prints a term through the run's terms", () => {
    const term = (id: string) => ({ kind: Value_Kind.Term, text: "", number: "", flag: false, term: { vocabulary: "arm.outcome", id, printed: "" }, missing: "" });
    const one = new Map([["p1", { ...byPaper.get("p1")!, rows: byPaper.get("p1")!.rows.map((row) => ({ ...row, cells: [{ field: "n_events", values: [term("outcome-1")], evidenceKeys: [], derivations: [] }] })) }]]);
    const terms = runTerms({ vocabularies: [{ name: "arm.outcome", entries: [{ id: "outcome-1", label: "First outcome" }], retired: [] }] });
    expect(dataRows(studies.slice(0, 1), one, wanted, terms)[0]!.exposed.events).toBe("First outcome");
  });

  it("names each arm's two fields in the member's words, and marks a derived one", () => {
    const frame = counts.runs[0]!.frames[0];
    const listed = studyRows(countsSpec.comparability, { comparability: countsSpec.comparability }, byPaper);
    const reported = armFields(listed, "exposure", wanted, frame);
    expect(armHeader(reported)).toBe("n events of n total");
    const calculated = derivedCountsFixture({ mode: "computed" }).runs[0]!.frames[0];
    expect(armHeader(armFields(listed, "exposure", wanted, calculated))).toBe("n events · derived of n total");
    expect(armHeader(armFields([], "exposure", wanted, calculated))).toBe("n events · derived of n total");
  });

  it("does not call a field derived where no entity holds it", () => {
    const calculated = derivedCountsFixture({ mode: "computed" }).runs[0]!.frames[0];
    expect(armFields([], "exposure", { events: "no_such_field", total: "n_total" }, calculated)).toMatchObject({ eventsDerived: false });
  });

  it("reads an arm that was never read as no arm, and a cell it leaves empty as missing", () => {
    expect(countText(undefined, wanted, terms)).toBe("missing");
    const arm = byPaper.get("p1")!.rows[0]!;
    expect(countText({ ...arm, cells: [] }, wanted, terms)).toBe("missing");
  });
});
