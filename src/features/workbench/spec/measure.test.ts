import { AnalysisMeasure_Kind, type AnalysisStep } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { measureChange, measureOfParam, mismatches, retargeted } from "./measure";
import { draftFor, type SpecContent } from "./model";

const step = (key: string, call: string, measure?: string): AnalysisStep => ({
  step: key,
  call,
  params: measure === undefined ? [] : [{ name: "measure", value: measure }],
  why: "",
});
const plan = [step("s1", "effect_sizes", "odds_ratio"), step("s2", "pool")];
const contentOf = (steps: AnalysisStep[], measure = AnalysisMeasure_Kind.OddsRatio): SpecContent => {
  const draft = draftFor("r", "s");
  return { ...draft, selection: { ...draft.selection!, measure }, plan: steps };
};

describe("the plan's measure", () => {
  it("names each effect_sizes step whose measure is not the selection's", () => {
    expect(mismatches(plan, AnalysisMeasure_Kind.OddsRatio)).toEqual([]);
    expect(mismatches(plan, AnalysisMeasure_Kind.RiskRatio)).toEqual([{ step: "s1", has: "odds_ratio", wants: "risk_ratio", known: true }]);
    expect(mismatches(plan, AnalysisMeasure_Kind.Unspecified)).toEqual([]);
    expect(mismatches([step("s3", "effect_sizes")], AnalysisMeasure_Kind.RiskRatio)).toEqual([{ step: "s3", has: undefined, wants: "risk_ratio", known: false }]);
    expect(mismatches([step("s4", "effect_sizes", "log_odds")], AnalysisMeasure_Kind.RiskRatio)[0]).toMatchObject({ has: "log_odds", known: false });
    expect(mismatches([step("s5", "pool", "risk_ratio")], AnalysisMeasure_Kind.OddsRatio)).toEqual([]);
  });

  it("sets the measure of each effect_sizes step the library's values name, and leaves any other step as written", () => {
    const edited = [...plan, step("s3", "effect_sizes", "log_odds")];
    const { plan: next, updated, left } = retargeted(edited, AnalysisMeasure_Kind.RiskRatio);
    expect(updated).toEqual(["s1"]);
    expect(left).toEqual([{ step: "s3", has: "log_odds", wants: "risk_ratio", known: false }]);
    expect(next[0]!.params).toEqual([{ name: "measure", value: "risk_ratio" }]);
    expect(next[1]).toBe(edited[1]);
    expect(next[2]).toBe(edited[2]);
    expect(edited[0]!.params[0]!.value).toBe("odds_ratio");
  });

  it("retargets only effect_sizes steps, whatever other call names a measure", () => {
    const mixed = [step("s1", "pool", "odds_ratio"), step("s2", "effect_sizes", "odds_ratio"), step("s3", "leave_one_out", "odds_ratio")];
    const { plan: next, updated } = retargeted(mixed, AnalysisMeasure_Kind.RiskRatio);
    expect(updated).toEqual(["s2"]);
    expect(next.map((s) => s.params[0]!.value)).toEqual(["odds_ratio", "risk_ratio", "odds_ratio"]);
  });

  it("names the measure a step's parameter value names, and Unspecified for none or one the app does not know", () => {
    expect(measureOfParam("risk_ratio")).toBe(AnalysisMeasure_Kind.RiskRatio);
    expect(measureOfParam("odds_ratio")).toBe(AnalysisMeasure_Kind.OddsRatio);
    expect(measureOfParam("log_odds")).toBe(AnalysisMeasure_Kind.Unspecified);
    expect(measureOfParam(undefined)).toBe(AnalysisMeasure_Kind.Unspecified);
  });

  it("reads the old measure from the content it applies to", () => {
    expect(measureChange(contentOf(plan, AnalysisMeasure_Kind.RiskRatio), AnalysisMeasure_Kind.OddsRatio).note).toContain("from Risk ratio to Odds ratio");
  });

  it("writes the measure with the plan in one patch, and says old and new, and the steps changed or left", () => {
    const { patch, note } = measureChange(contentOf(plan), AnalysisMeasure_Kind.RiskRatio);
    expect(patch.selection).toEqual({ measure: AnalysisMeasure_Kind.RiskRatio });
    expect(patch.plan![0]!.params[0]!.value).toBe("risk_ratio");
    expect(note).toBe("Measure changed from Odds ratio to Risk ratio. The plan's step s1 now computes Risk ratio.");
    const odd = measureChange(contentOf([step("s1", "effect_sizes", "log_odds"), step("s2", "effect_sizes")]), AnalysisMeasure_Kind.RiskRatio);
    expect(odd.patch.plan).toBeUndefined();
    expect(odd.note).toContain("Step s1 names log_odds, so it was left as written. Step s2 names no measure, so it was left as written. See Agent's model.");
  });
});
