import { AnalysisSpec_Change_Kind, AnalysisSpec_Part, type AnalysisSpec_Change } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { AGENT, MEMBER, SPEC, studiesFixture } from "./fixtures";
import {
  agentChoices,
  estimateText,
  isAgentAct,
  leaveOut,
  nText,
  obtained,
  putBack,
  remaining,
  reportedOrDerived,
  standing,
  studyRows,
} from "./model";

const fixture = studiesFixture();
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

  it("reads the estimate, interval and n from the standing row's cells, and the dash where there is none", () => {
    expect(estimateText(standing(row("p1")))).toBe("1.8 (95% CI 1.1–2.9)");
    expect(nText(standing(row("p1")))).toBe("120");
    expect(estimateText(standing(row("p4")))).toBe("—");
    expect(nText(standing(row("p4")))).toBe("—");
  });

  it("reads reported or derived from the estimate field's mode", () => {
    expect(reportedOrDerived(run, standing(row("p1")), "s001")).toBe("Reported");
    expect(reportedOrDerived(run, standing(row("p4")), "s001")).toBeUndefined();
    const computed = {
      ...run!,
      frames: run!.frames.map((f) => ({
        ...f,
        entities: f.entities.map((e) => ({ ...e, fields: e.fields.map((field) => ({ ...field, mode: "computed" })) })),
      })),
    };
    expect(reportedOrDerived(computed, standing(row("p2")), "s001")).toBe("Derived");
    expect(reportedOrDerived(computed, standing(row("p2")), "other")).toBe("Reported");
    const read = structuredClone(computed);
    for (const f of read.frames) for (const e of f.entities) for (const field of e.fields) field.mode = "read";
    expect(reportedOrDerived(read, standing(row("p2")), "s001")).toBe("Derived");
    for (const f of read.frames) for (const e of f.entities) for (const field of e.fields) field.mode = "stated";
    expect(reportedOrDerived(read, standing(row("p2")), "s001")).toBe("Reported");
  });

  it("labels a Bayesian interval as an HPD interval", () => {
    const bayes = structuredClone(standing(row("p1"))!);
    bayes.cells[0]!.values[0]!.text = "bayesian_posterior_odds_ratio";
    expect(estimateText(bayes)).toBe("1.8 (HPD interval 1.1–2.9)");
  });

  it("describes how a field is obtained only from the frame of the result's version", () => {
    expect(obtained(run, "effect_size", "s001")).toBe("Printed in the paper");
    expect(obtained(run, "effect_size", "other")).toBe("");
    expect(obtained(run, "no_such_field", "s001")).toBe("");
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
