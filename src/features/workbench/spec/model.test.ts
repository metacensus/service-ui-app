import { AnalysisFilter_Operator, AnalysisMeasure_Kind, AnalysisSandbox_Kind, AnalysisSpec_Part } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { applyPatch, draftFor, isComplete, missingParts } from "./model";

const filter = (field: string) => ({ field, operator: AnalysisFilter_Operator.In, values: ["a"], acts: [] });

describe("the spec model", () => {
  it("merges a patch's selection one level down and replaces the rest", () => {
    const draft = draftFor("run-1", "s001");
    const next = applyPatch(draft, { question: "Q", selection: { outcome: filter("outcome") } });
    expect(next.question).toBe("Q");
    expect(next.selection).toMatchObject({ runId: "run-1", schemaVersion: "s001", outcome: filter("outcome") });
    expect(next.plan).toBe(draft.plan);
  });

  it("starts a new exploration in the sandbox chosen, which a patch naming another replaces", () => {
    const draft = draftFor("run-1", "s001", AnalysisSandbox_Kind.StatsR);
    expect(draft.sandbox).toBe(AnalysisSandbox_Kind.StatsR);
    expect(applyPatch(draft, { question: "Q" }).sandbox).toBe(AnalysisSandbox_Kind.StatsR);
    expect(applyPatch(draft, { sandbox: AnalysisSandbox_Kind.StatsPython }).sandbox).toBe(AnalysisSandbox_Kind.StatsPython);
  });

  it("starts a new exploration with the counts given, which a patch's replace", () => {
    const draft = draftFor("run-1", "s001", AnalysisSandbox_Kind.Unspecified, { events: "events", total: "total" });
    expect(draft.selection?.counts).toEqual({ events: "events", total: "total" });
    expect(applyPatch(draft, { selection: { counts: { events: "cases", total: "n" } } }).selection?.counts).toEqual({ events: "cases", total: "n" });
    expect(draftFor("run-1", "s001").selection?.counts).toBeUndefined();
  });

  it("names each unset part in order, and none once all four are set", () => {
    const draft = draftFor("run-1", "s001");
    expect(missingParts(draft)).toEqual([AnalysisSpec_Part.Outcome, AnalysisSpec_Part.Exposure, AnalysisSpec_Part.Comparator, AnalysisSpec_Part.Measure]);
    const some = applyPatch(draft, { selection: { exposure: filter("exposure"), measure: AnalysisMeasure_Kind.OddsRatio } });
    expect(missingParts(some)).toEqual([AnalysisSpec_Part.Outcome, AnalysisSpec_Part.Comparator]);
    const all = applyPatch(some, { selection: { outcome: filter("outcome"), comparator: filter("comparator") } });
    expect(missingParts(all)).toEqual([]);
    expect(missingParts({ ...draft, selection: undefined })).toHaveLength(4);
  });

  it("counts a measure the wire leaves out, as protojson does an Unspecified enum, as unset", () => {
    const set = applyPatch(draftFor("run-1", "s001"), { selection: { measure: AnalysisMeasure_Kind.OddsRatio } });
    const { measure: _measure, ...bare } = set.selection!;
    expect(missingParts({ ...set, selection: bare as typeof set.selection })).toContain(AnalysisSpec_Part.Measure);
  });

  it("is complete once outcome, exposure, comparator and measure are set", () => {
    const partial = applyPatch(draftFor("run-1", "s001"), {
      selection: { outcome: filter("outcome"), exposure: filter("exposure"), comparator: filter("comparator") },
    });
    expect(isComplete(partial)).toBe(false);
    expect(isComplete(applyPatch(partial, { selection: { measure: AnalysisMeasure_Kind.OddsRatio } }))).toBe(true);
  });
});
