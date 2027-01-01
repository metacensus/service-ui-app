import {
  AnalysisFilter_Operator,
  AnalysisMeasure_Kind,
  AnalysisSpec_Part as Part,
  type AnalysisFilter,
  type AnalysisSelection,
  type AnalysisSpec,
} from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { yourDataFixture } from "../your-data/fixtures";
import { needed, removedParams, removedSteps, setBy } from "./authorship";

const base = yourDataFixture().specs.filter((s) => s.id === "as2").at(-1)!;

/** A revision of the fixture's spec with `selection` over its own, from a proposal with that `seq`, or from the member's own write at 0. */
const revision = (n: number, selection: Partial<AnalysisSelection> = {}, fromProposal = 0, userId = "u1"): AnalysisSpec => ({
  ...base,
  revision: n,
  selection: { ...base.selection!, ...selection },
  fromProposal,
  userId,
});

const filter = (field: string, value: string): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values: [value], acts: [] });
const outcome = (value: string) => ({ outcome: filter("outcome", value) });
const risk = AnalysisMeasure_Kind.RiskRatio;

describe("which chips the agent set", () => {
  it("names the revision, the member and the revision before when the last change to a chip came from a proposal", () => {
    const [r2, r3] = [revision(2), revision(3, outcome("b"), 7)];
    const [r4, r5] = [revision(4, { ...outcome("b"), measure: risk }), revision(5, { ...outcome("b"), measure: risk, tally: "dose" })];
    const marked = setBy([r2, r3, r4, r5], 2, Part.Outcome);
    expect(marked).toMatchObject({ revision: 3, userId: "u1", before: r2 });
  });

  it("holds no mark once a member's own write changes the chip, and none for the chips of a proposal it did not touch", () => {
    const [r2, r3] = [revision(2), revision(3, outcome("b"), 7)];
    const r4 = revision(4, outcome("c"));
    expect(setBy([r2, r3, r4], 2, Part.Outcome)).toBeUndefined();
    expect(setBy([r2, r3, r4], 2, Part.Exposure)).toBeUndefined();
  });

  it("names the later proposal when another proposal changes the chip again", () => {
    const [r2, r3] = [revision(2), revision(3, outcome("b"), 7)];
    expect(setBy([r2, r3, revision(4, outcome("c"), 9, "u2")], 2, Part.Outcome)).toMatchObject({ revision: 4, userId: "u2", before: r3 });
  });

  it("holds no mark after an Undo, which writes the earlier content back as a member's revision", () => {
    const [r2, r3] = [revision(2), revision(3, outcome("b"), 7)];
    expect(setBy([r2, r3, revision(4)], 2, Part.Outcome)).toBeUndefined();
  });

  it("keys a filter by its field, so another filter's later change leaves the first marked", () => {
    const setting = filter("setting", "inpatient");
    const [r2, r3] = [revision(2), revision(3, { filters: [setting] }, 7)];
    const r4 = revision(4, { filters: [setting, filter("region", "EU")] });
    expect(setBy([r2, r3, r4], 2, Part.Filter, "setting")).toMatchObject({ revision: 3 });
    expect(setBy([r2, r3, r4], 2, Part.Filter, "region")).toBeUndefined();
  });

  it("marks the measure, Counts and Values by their part alone", () => {
    const [r2, r3] = [revision(2), revision(3, { measure: risk, counts: { events: "events", total: "total" }, includeDerived: true }, 7)];
    for (const part of [Part.Measure, Part.Counts, Part.Derived]) expect(setBy([r2, r3], 2, part)).toMatchObject({ revision: 3 });
  });

  it("holds no mark for a chip last changed at or below the floor", () => {
    const [r1, r2, r3] = [revision(1), revision(2, outcome("b"), 7), revision(3, { ...outcome("b"), measure: risk })];
    expect(setBy([r1, r2, r3], 2, Part.Outcome)).toBeUndefined();
  });

  it("holds no mark and reads no revision where no proposal sets a floor", () => {
    expect(needed(5, undefined)).toEqual([]);
    expect(setBy([revision(5, outcome("b"), 7)], undefined, Part.Outcome)).toBeUndefined();
  });

  it("reads each revision from the floor up to the one before the latest", () => {
    expect(needed(5, 2)).toEqual([2, 3, 4]);
    expect(needed(3, 3)).toEqual([]);
  });

  it("holds no mark for now while a revision of the walk, or the one before the chip's, is not read", () => {
    const [r2, r3] = [revision(2), revision(3, outcome("b"), 7)];
    const r5 = revision(5, { ...outcome("b"), tally: "dose" });
    expect(setBy([r2, r3, r5], 2, Part.Outcome)).toBeUndefined();
    expect(setBy([r3, revision(4, outcome("b"))], 2, Part.Outcome)).toBeUndefined();
  });
});

describe("which parameters of a step the agent set", () => {
  const step = (method: string, tau = "reml") => ({ step: "s3", call: "pool", why: "", params: [{ name: "method", value: method }, { name: "tau_squared", value: tau }] });
  const withPlan = (n: number, plan: AnalysisSpec["plan"], fromProposal = 0): AnalysisSpec => ({ ...revision(n, {}, fromProposal), plan });
  const r2 = withPlan(2, []);
  const r3 = withPlan(3, [step("random_effects")], 7);

  it("marks each parameter of a step the agent added, by the revision that added it", () => {
    expect(setBy([r2, r3], 2, Part.Step, "s3", "method")).toMatchObject({ revision: 3, before: r2 });
    expect(setBy([r2, r3], 2, Part.Step, "s3", "tau_squared")).toMatchObject({ revision: 3 });
  });

  it("clears only the parameter a member later edits", () => {
    const r4 = withPlan(4, [step("fixed_effect")]);
    expect(setBy([r2, r3, r4], 2, Part.Step, "s3", "method")).toBeUndefined();
    expect(setBy([r2, r3, r4], 2, Part.Step, "s3", "tau_squared")).toMatchObject({ revision: 3 });
  });

  it("names a later proposal's revision for the parameter it changes", () => {
    const r4 = withPlan(4, [step("fixed_effect")], 9);
    expect(setBy([r2, r3, r4], 2, Part.Step, "s3", "method")).toMatchObject({ revision: 4, before: r3 });
    expect(setBy([r2, r3, r4], 2, Part.Step, "s3", "tau_squared")).toMatchObject({ revision: 3 });
  });

  it("marks no parameter of a step nothing changed above the floor", () => {
    const held = withPlan(2, [step("random_effects")]);
    expect(setBy([held, withPlan(3, [step("random_effects")], 0)], 2, Part.Step, "s3", "method")).toBeUndefined();
  });
});

describe("what a proposal removed from the plan", () => {
  const call = (key: string, ...params: string[]) => ({ step: key, call: "pool", why: `Why ${key}.`, params: params.map((name) => ({ name, value: "x" })) });
  const withPlan = (n: number, plan: AnalysisSpec["plan"], fromProposal = 0): AnalysisSpec => ({ ...revision(n, {}, fromProposal), plan });
  const r2 = withPlan(2, [call("s1"), call("s2", "method", "tau"), call("s3")]);

  it("names a step a proposal removed, the revision that removed it, the step as it was and the step it followed", () => {
    const r3 = withPlan(3, [call("s1"), call("s2", "method", "tau")], 7);
    expect(removedSteps([r2, r3], 2)).toMatchObject([{ revision: 3, userId: "u1", after: "s2", step: { step: "s3", why: "Why s3." } }]);
    const r3b = withPlan(3, [call("s2", "method", "tau"), call("s3")], 7);
    expect(removedSteps([r2, r3b], 2)).toMatchObject([{ after: undefined, step: { step: "s1" } }]);
  });

  it("follows the nearest earlier step the plan still holds", () => {
    const r3 = withPlan(3, [call("s1")], 7);
    expect(removedSteps([r2, r3], 2).map((r) => [r.step.step, r.after])).toEqual([["s2", "s1"], ["s3", "s1"]]);
  });

  it("holds no mark once a member's write restores the step, or for a removal the member made", () => {
    const r3 = withPlan(3, [call("s1"), call("s2", "method", "tau")], 7);
    const restored = withPlan(4, [call("s1"), call("s2", "method", "tau"), call("s3")]);
    expect(removedSteps([r2, r3, restored], 2)).toEqual([]);
    const own = withPlan(3, [call("s1"), call("s2", "method", "tau")]);
    expect(removedSteps([r2, own], 2)).toEqual([]);
  });

  it("holds no mark for a removal at or below the floor, or while a revision is unread, or without a floor", () => {
    const r3 = withPlan(3, [call("s1")], 7);
    expect(removedSteps([r2, r3], 3)).toEqual([]);
    expect(removedSteps([r3, withPlan(5, [call("s1")])], 2)).toEqual([]);
    expect(removedSteps([r2, r3], undefined)).toEqual([]);
  });

  it("names a parameter a proposal removed from a step the plan holds, with the step as it was", () => {
    const r3 = withPlan(3, [call("s1"), call("s2", "method"), call("s3")], 7);
    expect(removedParams([r2, r3], 2, "s2")).toMatchObject([{ revision: 3, param: { name: "tau" }, step: { step: "s2" }, before: r2 }]);
    expect(removedParams([r2, r3], 2, "s1")).toEqual([]);
  });

  it("clears the parameter a member's later write sets again, and leaves the other removals", () => {
    const r3 = withPlan(3, [call("s1"), call("s2"), call("s3")], 7);
    const r4 = withPlan(4, [call("s1"), call("s2", "tau"), call("s3")]);
    expect(removedParams([r2, r3], 2, "s2").map((r) => r.param.name)).toEqual(["method", "tau"]);
    expect(removedParams([r2, r3, r4], 2, "s2").map((r) => r.param.name)).toEqual(["method"]);
  });

  it("keeps a removed step's mark when a member's later write edits another step's parameter", () => {
    const r3 = withPlan(3, [call("s1"), call("s2", "method", "tau")], 7);
    const r4 = withPlan(4, [call("s1"), call("s2", "method")]);
    expect(removedSteps([r2, r3, r4], 2)).toMatchObject([{ revision: 3, step: { step: "s3" } }]);
  });

  it("names no parameter of a step the plan no longer holds", () => {
    const r3 = withPlan(3, [call("s1"), call("s3")], 7);
    expect(removedParams([r2, r3], 2, "s2")).toEqual([]);
  });
});
