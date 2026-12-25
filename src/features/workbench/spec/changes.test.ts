import {
  AnalysisFilter_Operator,
  AnalysisMeasure_Kind,
  AnalysisSpec_Change_Kind as Kind,
  AnalysisSpec_Part as Part,
} from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { sampleFixture } from "../fake/fixtures";
import { applyPatch, contentOf } from "./model";
import { changesOf } from "./changes";

const before = contentOf(sampleFixture().specs.find((s) => s.id === "as1")!);
const filter = (field: string) => ({ field, operator: AnalysisFilter_Operator.In, values: ["adult"], acts: [] });

describe("a proposal's changes", () => {
  it("is empty for the same content", () => {
    expect(changesOf(before, before)).toEqual([]);
  });

  it("names a clause the spec holds once with an empty key, and each of many by its key", () => {
    const after = applyPatch(before, {
      selection: { measure: AnalysisMeasure_Kind.RiskRatio, filters: [filter("age")] },
      plan: [{ step: "s2", call: "leave_one_out", params: [], why: "" }],
    });
    expect(changesOf(before, after)).toEqual([
      { part: Part.Measure, key: "", kind: Kind.Changed },
      { part: Part.Filter, key: "age", kind: Kind.Added },
      { part: Part.Step, key: "s2", kind: Kind.Added },
      { part: Part.Step, key: "s1", kind: Kind.Removed },
    ]);
  });

  it("names the tally when a field is chosen or cleared", () => {
    const chosen = applyPatch(before, { selection: { tally: "weight_kg" } });
    expect(changesOf(before, chosen)).toEqual([{ part: Part.Tally, key: "", kind: Kind.Changed }]);
    expect(changesOf(chosen, before)).toEqual([{ part: Part.Tally, key: "", kind: Kind.Changed }]);
  });
});
