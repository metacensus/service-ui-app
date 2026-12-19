import { describe, expect, it } from "vitest";
import {
  AnalysisFilter_Operator,
  AnalysisMeasure_Kind,
  AnalysisSpec_Change_Kind as Kind,
  AnalysisSpec_Part as Part,
  type AnalysisFilter,
  type AnalysisStep,
} from "@metacensus/library-api";
import { applyPatch, draftFor, type SpecContent } from "../spec/model";
import { changesModel, lineText, linesOf, picked, runsOnApply, statusOf, undoable, whole } from "./model";

const keeps = (field: string, values: string[]): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });
const step = (id: string, method: string): AnalysisStep => ({ step: id, call: "pool", params: [{ name: "method", value: method }], why: "" });

const draft = draftFor("run-1", "s001");
const base: SpecContent = {
  ...draft,
  question: "Risk by dose",
  selection: { ...draft.selection!, outcome: keeps("outcome", ["toxicity"]), measure: AnalysisMeasure_Kind.OddsRatio, filters: [keeps("setting", ["inpatient"])] },
  plan: [step("s1", "fixed")],
};
const patch = {
  selection: { measure: AnalysisMeasure_Kind.RiskRatio, filters: [keeps("region", ["EU"])] },
  plan: [step("s1", "random_effects")],
};

describe("a proposal's lines", () => {
  it("are its changes from the spec, one per part and keyed part", () => {
    expect(linesOf(base, patch).map(lineText)).toEqual([
      "Change the measure",
      "Add filter region",
      "Remove filter setting",
      "Change step s1",
    ]);
  });

  it("offer a run only where they change the model", () => {
    expect(changesModel(linesOf(base, patch))).toBe(true);
    expect(changesModel(linesOf(base, { selection: { measure: AnalysisMeasure_Kind.RiskRatio } }))).toBe(false);
  });
});

describe("the ticked changes", () => {
  const lines = linesOf(base, patch);
  const only = (...parts: [Part, string][]) => lines.filter((l) => parts.some(([part, key]) => l.part === part && l.key === key));

  it("apply all of a proposal when every line is ticked", () => {
    expect(applyPatch(base, picked(base, patch, lines))).toEqual(applyPatch(base, patch));
  });

  it("leave each unticked line's part as the spec has it", () => {
    const after = applyPatch(base, picked(base, patch, only([Part.Measure, ""], [Part.Filter, "region"])));
    expect(after.selection?.measure).toBe(AnalysisMeasure_Kind.RiskRatio);
    expect(after.selection?.filters.map((f) => f.field)).toEqual(["region", "setting"]);
    expect(after.plan).toEqual(base.plan);
    expect(linesOf(base, picked(base, patch, only([Part.Measure, ""])))).toEqual([{ part: Part.Measure, key: "", kind: Kind.Changed }]);
  });

  it("change nothing when none is ticked", () => {
    expect(applyPatch(base, picked(base, patch, []))).toEqual(base);
  });
});

describe("writing a revision back whole", () => {
  it("clears a clause the content leaves unset", () => {
    const { outcome: _, ...unset } = base.selection!;
    const content = { ...base, selection: unset };
    expect(applyPatch(base, whole(content)).selection?.outcome).toBeUndefined();
  });
});

describe("whether Apply also confirms and runs", () => {
  const steps = linesOf(base, { plan: patch.plan });
  const mixed = linesOf(base, patch);

  it("does for steps alone over a confirmed revision, with a sandbox to run in and nothing holding Run", () => {
    expect(runsOnApply(steps, true, true, [])).toBe(true);
  });

  it("does not when Run would refuse the patched revision", () => {
    expect(runsOnApply(steps, true, true, ["steps"])).toBe(false);
    expect(runsOnApply(steps, true, true, ["studies"])).toBe(false);
    expect(runsOnApply(steps, true, true, ["counts"])).toBe(false);
  });

  it("does not once the selection, studies or data change too, over an unconfirmed revision, without a sandbox, or with nothing ticked", () => {
    expect(runsOnApply(mixed, true, true, [])).toBe(false);
    expect(runsOnApply([{ part: Part.Study, key: "p1", kind: Kind.Added }], true, true, [])).toBe(false);
    expect(runsOnApply(steps, false, true, [])).toBe(false);
    expect(runsOnApply(steps, true, false, [])).toBe(false);
    expect(runsOnApply([], true, true, [])).toBe(false);
  });
});

describe("a proposal's status", () => {
  it("is live for the newest not acted on, superseded for an older one, and what the member made of it otherwise", () => {
    expect(statusOf(4, 4, undefined)).toBe("live");
    expect(statusOf(2, 4, undefined)).toBe("superseded");
    expect(statusOf(2, 4, "applied")).toBe("applied");
    expect(statusOf(4, 4, "dismissed")).toBe("dismissed");
  });
});

describe("an Apply's Undo", () => {
  it("stands while the revision it wrote is the latest", () => {
    expect(undoable(3, 3)).toBe(true);
    expect(undoable(2, 3)).toBe(false);
  });

  it("is never offered by an Apply on an unsaved spec, so undoing the older of two cannot drop the newer", () => {
    expect(undoable(undefined, undefined)).toBe(false);
    expect(undoable(undefined, 3)).toBe(false);
  });
});
