import { AnalysisCaution_Kind, AnalysisFinding_Kind, AnalysisNotPoolable_Reason, Analysis_Status, type AnalysisStep } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { FixtureBuilder } from "../fake/fixtures";
import { LEFT_OUT_PAPER, LEFT_OUT_PLAN, LEFT_OUT_TWICE_PLAN, TWO_ESTIMATES_PLAN } from "../fake/fixtures";
import {
  estimateName,
  findingsOf,
  formatValue,
  keptByAll,
  leftOutOf,
  modelOf,
  narrativeAbout,
  notPoolableOnly,
  reading,
  tabsOf,
  valueLine,
  valueParts,
  valuesOf,
} from "./model";

const [complete, failed, running, notPoolable, two, aside, leftOut, leftTwice] = new FixtureBuilder()
  .spec("s")
  .analysis("a1", "s", "Complete")
  .analysis("a2", "s", "Failed")
  .analysis("a3", "s", "Running")
  .analysis("a4", "s", "NotPoolable")
  .analysis("a5", "s", "TwoEstimates")
  .analysis("a6", "s", "SetAside")
  .analysis("a7", "s", "LeftOutOfOne")
  .analysis("a8", "s", "LeftOutTwice")
  .build().analyses;
const plan = new FixtureBuilder().spec("s").build().specs[0]!.plan;

describe("a result's values", () => {
  it("are written to two places, two figures under 0.01, and whole numbers as printed", () => {
    expect(["1.8", "0.003", "12", "0", "-0.25", ""].map(formatValue)).toEqual(["1.80", "0.0030", "12", "0", "-0.25", ""]);
  });

  it("resolve the narrative's references through the receipt, a dash for one it lacks", () => {
    const values = valuesOf(complete!);
    expect(reading("OR {s1/estimate} ({s1/ci95_lower} to {s1/ci95_upper}), {s9/none}", values)).toBe("OR 1.80 (1.30 to 2.40), —");
  });
});

describe("a result's findings", () => {
  it("make a tab each: Forest, Heterogeneity, each table by its title, and Data", () => {
    const findings = findingsOf(complete!.findings, plan);
    expect(tabsOf(findings).map((t) => t.label)).toEqual(["Forest", "Heterogeneity", "Leave one out", "Data"]);
    expect(findings.cautions).toEqual([AnalysisCaution_Kind.FewerThanFiveStudies, AnalysisCaution_Kind.HeterogeneityUnreliable]);
  });

  it("make no tab when the studies are not poolable", () => {
    expect(tabsOf(findingsOf(notPoolable!.findings))).toEqual([]);
  });

  it("name the model in words from the pooling step's method and tau_squared", () => {
    const step = (...params: [string, string][]) => [{ step: "s1", call: "pool", params: params.map(([name, value]) => ({ name, value })), why: "" }];
    expect(modelOf(step(["method", "random_effects"], ["tau_squared", "reml"]), "s1")).toBe("Random effects (REML)");
    expect(modelOf(step(["method", "random_effects"], ["tau_squared", "dersimonian_laird"]), "s1")).toBe("Random effects (DerSimonian-Laird)");
    expect(modelOf(step(["method", "fixed_effect"]), "s1")).toBe("Fixed effect");
    expect(modelOf(step(["method", "a_new_method"]), "s1")).toBe("a_new_method");
    expect(modelOf([], "s1")).toBeUndefined();
  });

  it("read a pool that names no method, or random effects alone, as the library's defaults: random effects by REML", () => {
    const step = (...params: [string, string][]) => [{ step: "s1", call: "pool", params: params.map(([name, value]) => ({ name, value })), why: "" }];
    expect(modelOf(step(["effect_sizes", "s0"]), "s1")).toBe("Random effects (REML)");
    expect(modelOf(step(["method", "random_effects"]), "s1")).toBe("Random effects (REML)");
    expect(modelOf([{ step: "s2", call: "heterogeneity", params: [], why: "" }], "s2")).toBe("heterogeneity");
  });

  it("keep every pooled estimate in order, each with the heterogeneity its step's pool parameter names", () => {
    const { estimates, pooled, heterogeneity, unmatched } = findingsOf(two!.findings, TWO_ESTIMATES_PLAN);
    expect(estimates.map((e) => [e.pooled.step, e.heterogeneity?.step])).toEqual([
      ["s1", "s2"],
      ["s3", "s4"],
    ]);
    expect([pooled?.step, heterogeneity?.step, unmatched]).toEqual(["s1", "s2", []]);
  });

  it("show no heterogeneity while the plan is unread", () => {
    expect(findingsOf(complete!.findings).estimates.map((e) => e.heterogeneity)).toEqual([undefined]);
    expect(findingsOf(two!.findings).unmatched).toEqual([]);
  });

  it("give a lone estimate a lone heterogeneity only when its step names no pool, never another pool's", () => {
    expect(findingsOf(complete!.findings, plan).estimates.map((e) => e.heterogeneity?.step)).toEqual(["s1"]);
    // The heterogeneity of step s2 reads pool s3, which the one estimate, s1, is not.
    const elsewhere = [...plan, { step: "s2", call: "heterogeneity", params: [{ name: "pool", value: "s3" }], why: "" }];
    const findings = findingsOf(
      complete!.findings.map((f) => (f.heterogeneity ? { ...f, heterogeneity: { ...f.heterogeneity, step: "s2" } } : f)),
      elsewhere,
    );
    expect(findings.estimates.map((e) => e.heterogeneity)).toEqual([undefined]);
    expect(findings.unmatched.map((h) => h.step)).toEqual(["s2"]);
  });

  it("give a heterogeneity reported at a pool's own step to that pool's estimate alone", () => {
    const at = (step: string, ...params: [string, string][]): AnalysisStep => ({ step, call: "pool", params: params.map(([name, value]) => ({ name, value })), why: "" });
    // The one estimate pools at s1; the heterogeneity is that of another pool, s3.
    const another = findingsOf(
      complete!.findings.map((f) => (f.heterogeneity ? { ...f, heterogeneity: { ...f.heterogeneity, step: "s3" } } : f)),
      [at("s1"), at("s3")],
    );
    expect(another.estimates.map((e) => e.heterogeneity)).toEqual([undefined]);
    expect(another.unmatched.map((h) => h.step)).toEqual(["s3"]);
    // Two pools, each reporting its own heterogeneity at its step.
    const own = findingsOf(
      two!.findings.map((f) => (f.heterogeneity ? { ...f, heterogeneity: { ...f.heterogeneity, step: f.heterogeneity.step === "s2" ? "s1" : "s3" } } : f)),
      [at("s1"), at("s3", ["method", "fixed_effect"])],
    );
    expect(own.estimates.map((e) => [e.pooled.step, e.heterogeneity?.step])).toEqual([
      ["s1", "s1"],
      ["s3", "s3"],
    ]);
    expect(own.unmatched).toEqual([]);
  });

  it("show a heterogeneity no estimate claims in a tab under its own step", () => {
    const orphaned = TWO_ESTIMATES_PLAN.map((s) => (s.step === "s4" ? { ...s, params: [{ name: "pool", value: "s9" }] } : s));
    const findings = findingsOf(two!.findings, orphaned);
    expect(findings.unmatched.map((h) => h.step)).toEqual(["s4"]);
    expect(tabsOf(findings).map((t) => t.label)).toEqual(["Forest", "Heterogeneity", "Heterogeneity · s4", "Leave one out", "Data"]);
  });

  it("make the tabs of the chosen estimate alone, under the ordinary names", () => {
    const findings = findingsOf(two!.findings, TWO_ESTIMATES_PLAN);
    for (const step of ["s1", "s3", undefined]) expect(tabsOf(findings, step).map((t) => t.label)).toEqual(["Forest", "Heterogeneity", "Leave one out", "Data"]);
    const [forest] = tabsOf(findings, "s3");
    expect(forest!.kind === "forest" && forest!.pooled.step).toBe("s3");
  });

  it("keep every not-poolable finding, each with its own studies and reasons", () => {
    const second = { ...aside!.findings.at(-1)!, notPoolable: { reasons: [], studies: [], unblock: "More studies." } };
    const { notPoolables } = findingsOf([...aside!.findings, second]);
    expect(notPoolables.map((n) => [n.studies.length, n.unblock])).toEqual([
      [1, ""],
      [0, "More studies."],
    ]);
  });

  it("keep the estimate beside a not-poolable finding, with its tabs", () => {
    const findings = findingsOf(aside!.findings, plan);
    expect(notPoolableOnly(findings)).toBe(false);
    expect(notPoolableOnly(findingsOf(notPoolable!.findings))).toBe(true);
    expect(tabsOf(findings).map((t) => t.label)).toEqual(["Forest", "Heterogeneity", "Leave one out", "Data"]);
    expect(valueLine(aside!)).toBe("OR 1.80 (1.30–2.40)");
  });

  it("name what each estimate left out of a finding's studies, with the reasons the plan gives for it, and claim nothing of a study every estimate kept", () => {
    const { estimates } = findingsOf(leftOut!.findings, LEFT_OUT_PLAN);
    const finding = leftOut!.findings.at(-1)!.notPoolable!;
    expect(leftOutOf(finding, estimates, LEFT_OUT_PLAN).map((o) => [o.pooled.step, o.paperIds, o.reasons])).toEqual([["s5", [LEFT_OUT_PAPER], [AnalysisNotPoolable_Reason.Declined]]]);
    expect(leftOutOf(finding, estimates).map((o) => o.reasons)).toEqual([[]]);
    expect(leftOutOf({ ...finding, studies: [] }, estimates)).toEqual([]);
    expect(keptByAll(finding, estimates)).toEqual([]);
    expect(keptByAll({ ...finding, studies: [{ ...finding.studies[0]!, paperId: "paper-1" }] }, estimates)).toEqual(["paper-1"]);
    expect(estimateName(LEFT_OUT_PLAN, estimates[1]!.pooled)).toBe("Fixed effect · step s5");
  });

  it("give a study set aside twice each estimate's own reason", () => {
    const { estimates } = findingsOf(leftTwice!.findings, LEFT_OUT_TWICE_PLAN);
    const finding = leftTwice!.findings.at(-1)!.notPoolable!;
    expect(leftOutOf(finding, estimates, LEFT_OUT_TWICE_PLAN).map((o) => [o.pooled.step, o.paperIds, o.reasons])).toEqual([
      ["s2", [LEFT_OUT_PAPER], [AnalysisNotPoolable_Reason.MixedAdjustment]],
      ["s6", [LEFT_OUT_PAPER], [AnalysisNotPoolable_Reason.Declined]],
    ]);
  });

  it("place a reason on an arm pair by either arm's row, and on every row where the step names none", () => {
    const { estimates } = findingsOf(leftOut!.findings, LEFT_OUT_PLAN);
    const finding = leftOut!.findings.at(-1)!.notPoolable!;
    const pair = { ...finding, studies: [{ ...finding.studies[0]!, rowId: "", exposedRowId: "x-1", comparatorRowId: `${LEFT_OUT_PAPER}-0` }] };
    expect(leftOutOf(pair, estimates, LEFT_OUT_PLAN).map((o) => o.reasons)).toEqual([[AnalysisNotPoolable_Reason.Declined]]);
    const every = LEFT_OUT_PLAN.map((s) => (s.call === "not_poolable" ? { ...s, params: s.params.filter((p) => p.name !== "row") } : s));
    const other = { ...finding, studies: [{ ...finding.studies[0]!, rowId: "elsewhere" }] };
    expect(leftOutOf(other, estimates, every).map((o) => o.reasons)).toEqual([[AnalysisNotPoolable_Reason.Declined]]);
    expect(leftOutOf(other, estimates, LEFT_OUT_PLAN).map((o) => o.reasons)).toEqual([[]]);
  });

  it("say which estimates a narrative is about, by the steps its references name", () => {
    const { estimates } = findingsOf(two!.findings, TWO_ESTIMATES_PLAN);
    const about = (text: string) => narrativeAbout(text, estimates).map((e) => e.pooled.step);
    expect(about("OR {s1/estimate}.")).toEqual(["s1"]);
    expect(about("I² {s4/i_squared}%.")).toEqual(["s3"]);
    expect(about("{s1/estimate} against {s3/estimate}.")).toEqual(["s1", "s3"]);
    expect(about("The studies agree.")).toEqual([]);
  });

  it("name each caution by what its finding is about: an estimate's pool, heterogeneity or table its estimate, an unclaimed heterogeneity its tab, anything else nothing", () => {
    const orphaned = TWO_ESTIMATES_PLAN.map((s) => (s.step === "s4" ? { ...s, params: [{ name: "pool", value: "s9" }] } : s));
    const caution = AnalysisCaution_Kind.ZeroCellsRepaired;
    const findings = two!.findings.map((f) =>
      f.kind === AnalysisFinding_Kind.Table || f.kind === AnalysisFinding_Kind.Narrative ? { ...f, cautions: [caution] } : f,
    );
    const table = findings.find((f) => f.table)!;
    const away = { ...table, table: { ...table.table!, step: "s9" }, cautions: [AnalysisCaution_Kind.Unspecified] };
    expect(findingsOf([...findings, away], orphaned).named).toEqual([
      { about: "Random effects (REML) · step s1", caution: AnalysisCaution_Kind.FewerThanFiveStudies },
      { about: "Random effects (REML) · step s1", caution: AnalysisCaution_Kind.HeterogeneityUnreliable },
      { about: "Fixed effect · step s3", caution: AnalysisCaution_Kind.FewerThanFiveStudies },
      { about: "Heterogeneity · s4", caution: AnalysisCaution_Kind.HeterogeneityUnreliable },
      { about: "Random effects (REML) · step s1", caution },
      { about: undefined, caution },
      { about: undefined, caution: AnalysisCaution_Kind.Unspecified },
    ]);
  });

  it("read on a tab as the pooled estimate, or the state", () => {
    expect([complete, failed, running, notPoolable].map((a) => valueLine(a!))).toEqual(["OR 1.80 (1.30–2.40)", "Failed", "Running", "Not poolable"]);
    expect(valueLine(two!)).toBe("OR 1.80 (1.30–2.40) +1 more");
    expect(valueParts(two!)).toEqual({ value: "OR 1.80 (1.30–2.40)", more: "+1 more" });
    expect(valueLine({ ...complete!, status: Analysis_Status.Complete, findings: [] })).toBe("Complete");
  });
});
