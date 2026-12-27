import { runTerms } from "@metacensus/library-ui";
import { describe, expect, it } from "vitest";
import {
  AnalysisFilter_Operator,
  AnalysisMeasure_Kind,
  AnalysisSpec_Change_Kind as Kind,
  AnalysisSpec_Part as Part,
  type AnalysisFilter,
  type AnalysisStep,
} from "@metacensus/library-api";
import { changesOf } from "../spec/changes";
import { applyPatch, draftFor, type SpecContent, type SpecPatch } from "../spec/model";
import type { RunData } from "../your-data/model";
import { buttonText, changesModel, lineOf, linesOf, picked, rowsOf, runsOnApply, statusOf, undoable, whole, type Line } from "./model";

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

const data: RunData = {
  parents: {},
  fields: [
    { name: "outcome", type: "term", entity: "finding", description: "", required: true, derived: false, vocabulary: "v.outcome" },
    { name: "dose_level", type: "term", entity: "finding", description: "", required: false, derived: false, vocabulary: "v.dose" },
    { name: "dose", type: "term", entity: "finding", description: "", required: false, derived: false, vocabulary: "v.dose" },
    { name: "setting", type: "term", entity: "finding", description: "", required: false, derived: false, vocabulary: "v.setting" },
  ],
  countFields: [],
  rows: [],
  terms: runTerms({
    vocabularies: [
      { name: "v.outcome", entries: [{ id: "g2", label: "Grade 2" }, { id: "sev", label: "Severe" }, { id: "life", label: "Life-threatening" }], retired: [] },
      { name: "v.setting", entries: [{ id: "inpatient", label: "inpatient" }], retired: [] },
      { name: "v.dose", entries: [{ id: "std", label: "Standard" }, { id: "low", label: "Low" }], retired: [] },
    ],
  }),
} as unknown as RunData;
const names = { data, paper: (id: string) => `Paper ${id.toUpperCase()}`, run: (id: string) => (id === "run-2" ? "Second data set" : id === "run-1" ? "First data set" : id) };
const read = (before: SpecContent, change: SpecPatch) => {
  const after = applyPatch(before, change);
  return changesOf(before, after).map((c) => lineOf(c, before, after, names));
};
const withSelection = (selection: Partial<SpecContent["selection"]>): SpecContent => ({ ...base, selection: { ...base.selection!, ...selection } as SpecContent["selection"] });

describe("a proposal's lines", () => {
  it("name the element as the canvas does, and what it makes of it", () => {
    const outcome = withSelection({ outcome: keeps("outcome", ["sev"]) });
    expect(read(outcome, { selection: { outcome: keeps("outcome", ["sev", "life"]) } })).toEqual([
      { where: "Outcome", what: "Add Life-threatening", now: "now Severe only" },
    ]);
    expect(read(outcome, { selection: { outcome: keeps("outcome", ["life"]) } })).toEqual([
      { where: "Outcome", what: "Add Life-threatening, remove Severe", now: "now Severe" },
    ]);
    expect(read(outcome, { selection: { outcome: keeps("outcome", []) } })).toEqual([{ where: "Outcome", what: "Remove Severe", now: "now Severe" }]);
  });

  it("read a part the spec holds unset as not set", () => {
    const unset = withSelection({ measure: AnalysisMeasure_Kind.Unspecified });
    expect(read(unset, { selection: { measure: AnalysisMeasure_Kind.RiskRatio } })).toEqual([{ where: "Measure", what: "Risk ratio", now: "now not set" }]);
    expect(read(base, { selection: { measure: AnalysisMeasure_Kind.RiskRatio } })).toEqual([{ where: "Measure", what: "Risk ratio", now: "now Odds ratio" }]);
  });

  it("read an added filter by its field and values, a NotIn as not, and a removed one as removed", () => {
    const notIn = { field: "dose", operator: AnalysisFilter_Operator.NotIn, values: ["low"], acts: [] };
    expect(read(base, { selection: { filters: [...base.selection!.filters, keeps("dose", ["std"])] } })).toEqual([
      { where: "Filter", what: "dose is Standard", now: "new" },
    ]);
    expect(read(base, { selection: { filters: [...base.selection!.filters, notIn] } })[0]!.what).toBe("dose is not Low");
    expect(read(base, { selection: { filters: [] } })).toEqual([{ where: "Filter", what: "Remove setting is inpatient" }]);
  });

  it("read a filter by its field as the chips print it", () => {
    expect(read(base, { selection: { filters: [...base.selection!.filters, keeps("dose_level", ["std"])] } })).toEqual([
      { where: "Filter", what: "dose level is Standard", now: "new" },
    ]);
  });

  it("read a not-in filter's change as values left out", () => {
    const left = (values: string[]) => ({ field: "dose", operator: AnalysisFilter_Operator.NotIn, values, acts: [] });
    const held = withSelection({ filters: [left(["low"])] });
    expect(read(held, { selection: { filters: [left(["low", "std"])] } })).toEqual([{ where: "Filter", what: "Leave out Standard", now: "now leaving out Low" }]);
    expect(read(held, { selection: { filters: [left(["std"])] } })).toEqual([
      { where: "Filter", what: "Leave out Standard, stop leaving out Low", now: "now leaving out Low" },
    ]);
    expect(read(held, { selection: { filters: [left([])] } })[0]).toMatchObject({ what: "Stop leaving out Low", now: "now leaving out Low" });
  });

  it("name the data set a change moves to, and the one it leaves", () => {
    expect(read(base, { selection: { runId: "run-2" } })).toEqual([{ where: "Data set", what: "Second data set", now: "now First data set" }]);
  });

  it("read a changed study without a row as its paper's name alone", () => {
    const study = { paperId: "p1", rowId: "", why: "", acts: [], exposedRowId: "", comparatorRowId: "" };
    const held = { ...base, comparability: { variants: [], overlaps: [], exclusions: [], studies: [{ ...study, why: "a" }] } };
    expect(read(held, { comparability: { studies: [{ ...study, why: "b" }] } })).toEqual([{ where: "Study", what: "Paper P1" }]);
  });

  it("name a study by its paper's name, never its rows", () => {
    const study = { paperId: "p1", rowId: "r1", why: "", acts: [], exposedRowId: "", comparatorRowId: "" };
    const held = { ...base, comparability: { variants: [], overlaps: [], exclusions: [], studies: [study] } };
    const moved = read(held, { comparability: { studies: [{ ...study, rowId: "r2" }] } });
    expect(moved).toEqual([{ where: "Study", what: "Paper P1" }]);
  });

  it("name a study by its paper's name and a step by its call", () => {
    const study = { paperId: "p1", rowId: "r1", why: "", acts: [], exposedRowId: "", comparatorRowId: "" };
    expect(read(base, { comparability: { studies: [study], variants: [], overlaps: [], exclusions: [] } })).toEqual([{ where: "Study", what: "Paper P1", now: "new" }]);
    expect(read(base, { plan: [...base.plan, step("s2", "fixed")] })).toEqual([{ where: "Step", what: "pool(method=fixed)", now: "new" }]);
    expect(read(base, { plan: [step("s1", "random_effects")] })[0]).toEqual({ where: "Step", what: "pool(method=random_effects)", now: "now pool(method=fixed)" });
  });

  it("name a tally field as a member does", () => {
    expect(read(base, { selection: { tally: "dose" } })).toEqual([{ where: "Tally", what: "dose", now: "now not set" }]);
  });

  it("offer a run only where they change the model", () => {
    expect(changesModel(linesOf(base, patch))).toBe(true);
    expect(changesModel(linesOf(base, { selection: { measure: AnalysisMeasure_Kind.RiskRatio } }))).toBe(false);
  });
});

describe("the button", () => {
  const line = (part: Part): Line => ({ change: { part, key: "", kind: Kind.Changed }, where: "", what: "" });

  it("counts the ticked lines, and names where they go: filters when each is a filter, data when each is Your data's", () => {
    expect(buttonText([line(Part.Filter), line(Part.Filter)], false)).toBe("Use 2 in my filters");
    expect(buttonText([line(Part.Measure), line(Part.Outcome)], false)).toBe("Use 2 in my data");
    expect(buttonText([line(Part.Filter), line(Part.Counts)], false)).toBe("Use 2 in my data");
    expect(buttonText([line(Part.Measure), line(Part.Step)], false)).toBe("Use 2");
    expect(buttonText([], false)).toBe("Use 0");
    expect(buttonText([line(Part.Step)], true)).toBe("Apply and run");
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

  it("take a tally only when its line is ticked", () => {
    const tallied = { selection: { tally: "dose" } };
    const all = linesOf(base, tallied);
    expect(applyPatch(base, picked(base, tallied, all)).selection?.tally).toBe("dose");
    expect(applyPatch(base, picked(base, tallied, [])).selection?.tally).toBe("");
  });

  it("change nothing when none is ticked", () => {
    expect(applyPatch(base, picked(base, patch, []))).toEqual(base);
  });
});

describe("a proposal's model", () => {
  const model = { plan: [step("s1", "random_effects"), step("s2", "fixed"), { ...step("s3", "fixed"), params: [{ name: "input", value: "s2" }] }] };
  const lines = linesOf(base, model).map((change) => ({ change, ...lineOf(change, base, applyPatch(base, model), { data: undefined, paper: String, run: String }) }));

  it("is one Model line in place of a line per step", () => {
    expect(lines).toHaveLength(3);
    const rows = rowsOf([lineOf0(Part.Measure), ...lines]);
    expect(rows.map((row) => row.line.where)).toEqual(["Measure", "Model"]);
    expect(rows[1]?.changes).toEqual(lines.map((line) => line.change));
  });

  it("is written whole when any of its changes is ticked, and not at all when none is", () => {
    const whole = applyPatch(base, picked(base, model, rowsOf(lines)[0]!.changes));
    expect(whole.plan).toEqual(applyPatch(base, model).plan);
    expect(applyPatch(base, picked(base, model, [lines[0]!.change])).plan).toEqual(applyPatch(base, model).plan);
    expect(applyPatch(base, picked(base, model, [])).plan).toEqual(base.plan);
  });
});

const lineOf0 = (part: Part): Line => ({ change: { part, key: "", kind: Kind.Changed }, where: "Measure", what: "x" });

describe("writing a revision back whole", () => {
  it("clears a clause the content leaves unset", () => {
    const { outcome: _, ...unset } = base.selection!;
    const content = { ...base, selection: unset };
    expect(applyPatch(base, whole(content)).selection?.outcome).toBeUndefined();
  });

  it("clears Counts, and writes the Tally, the content leaves unset, as Undo after a proposal that set them", () => {
    const { counts: _c, ...unset } = base.selection!;
    const previous = { ...base, selection: { ...unset, tally: "" } };
    const used = applyPatch(previous, { selection: { counts: { events: "cases", total: "n" }, tally: "weight" } });
    expect(used.selection).toMatchObject({ counts: { events: "cases", total: "n" }, tally: "weight" });
    const undone = applyPatch(used, whole(previous));
    expect(undone.selection?.counts).toBeUndefined();
    expect(undone.selection?.tally).toBe("");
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
