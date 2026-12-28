import type { AnalysisStep } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { plainOf, sentenceOf } from "./sentences";

const st = (step: string, call: string, ...params: [string, string][]): AnalysisStep => ({
  step,
  call,
  params: params.map(([name, value]) => ({ name, value })),
  why: "",
});
const read = (plan: AnalysisStep[], at = plan.length - 1) => {
  const parts = sentenceOf(plan, plan[at]!);
  return parts && plainOf(parts);
};
const effects = (measure: string) => st("s1", "effect_sizes", ["input", "input.csv"], ["measure", measure]);

describe("effect_sizes", () => {
  it("names the measure and the input", () => {
    expect(read([effects("odds_ratio")])).toBe("Works out the odds ratio of each study in input.csv.");
    expect(read([effects("risk_ratio")])).toBe("Works out the risk ratio of each study in input.csv.");
  });

  it("reads as its call for an unknown measure, none, or no input", () => {
    expect(read([effects("log_odds")])).toBeUndefined();
    expect(read([st("s1", "effect_sizes", ["input", "input.csv"])])).toBeUndefined();
    expect(read([st("s1", "effect_sizes", ["measure", "odds_ratio"])])).toBeUndefined();
  });
});

describe("not_poolable", () => {
  const plan = (reason: string, ...row: [string, string][]) => [effects("odds_ratio"), st("s2", "not_poolable", ["effect_sizes", "s1"], ["reason", reason], ...row)];

  it("sets aside every study when row is empty, or absent", () => {
    expect(read(plan("declined"))).toBe("Sets aside every study of step 1, because its odds ratio can't be computed without the agent's agreement to include it.");
    expect(read(plan("declined", ["row", ""]))).toContain("Sets aside every study of step 1,");
  });

  it("sets aside a row", () => {
    expect(read(plan("declined", ["row", "Arm A"]))).toContain("Sets aside row Arm A of step 1,");
  });

  it.each([
    ["fewer_than_two_studies", "a second study"],
    ["mixed_adjustment", "estimates adjusted the same way as the rest"],
    ["overlap_unresolved", "a choice of which of two overlapping papers to keep"],
    ["unmapped_variants", "each variant mapped to a known one"],
    ["declined", "the agent's agreement to include it"],
  ])("says what %s lacks", (reason, lack) => {
    expect(read(plan(reason))).toBe(`Sets aside every study of step 1, because its odds ratio can't be computed without ${lack}.`);
  });

  it("names the measure of the effect sizes it refers to", () => {
    expect(read([effects("risk_ratio"), plan("declined")[1]!])).toContain("its risk ratio can't");
  });

  it("says estimate where the chain does not resolve", () => {
    expect(read([st("s2", "not_poolable", ["effect_sizes", "s9"], ["reason", "declined"])])).toBe(
      "Sets aside every study of s9, because its estimate can't be computed without the agent's agreement to include it.",
    );
  });

  it("reads as its call for a reason outside the five, or none", () => {
    expect(read(plan("because"))).toBeUndefined();
    expect(read([effects("odds_ratio"), st("s2", "not_poolable", ["effect_sizes", "s1"])])).toBeUndefined();
  });
});

describe("pool", () => {
  const pool = (...params: [string, string][]) => [effects("odds_ratio"), st("s2", "pool", ["effect_sizes", "s1"], ...params)];

  it("treats fixed-effect studies as sharing one effect", () => {
    expect(read(pool(["method", "fixed_effect"]))).toBe("Pools the studies of step 1 into one estimate, treating them as sharing one true effect.");
  });

  it("estimates the variation by each estimator", () => {
    expect(read(pool(["method", "random_effects"], ["tau_squared", "reml"]))).toBe(
      "Pools the studies of step 1 into one estimate, letting each study have its own true effect, with the variation between studies estimated by restricted maximum likelihood.",
    );
    expect(read(pool(["method", "random_effects"], ["tau_squared", "dersimonian_laird"]))).toContain("estimated by the DerSimonian-Laird method.");
  });

  it("takes random effects and REML where they are omitted", () => {
    expect(read(pool())).toBe(read(pool(["method", "random_effects"], ["tau_squared", "reml"])));
  });

  it("reads as its call for a method or estimator outside the library's", () => {
    expect(read(pool(["method", "bayes"]))).toBeUndefined();
    expect(read(pool(["tau_squared", "guess"]))).toBeUndefined();
  });
});

describe("heterogeneity and forest_plot", () => {
  const chain = [effects("risk_ratio"), st("s2", "pool", ["effect_sizes", "s1"]), st("s3", "heterogeneity", ["pool", "s2"]), st("s4", "forest_plot", ["pool", "s2"], ["file", "plot.svg"])];

  it("measures the spread around the pooled estimate", () => {
    expect(read(chain, 2)).toBe("Measures how far the studies spread around the pooled estimate of step 2.");
  });

  it("draws each study's measure along the chain, and saves the file", () => {
    expect(read(chain, 3)).toBe("Draws each study's risk ratio and the pooled estimate of step 2, and saves the plot as plot.svg.");
  });

  it("says estimate where the chain breaks", () => {
    expect(read([chain[1]!, chain[3]!], 1)).toBe("Draws each study's estimate and the pooled estimate of step 1, and saves the plot as plot.svg.");
    expect(read([chain[3]!])).toBe("Draws each study's estimate and the pooled estimate of s2, and saves the plot as plot.svg.");
  });

  it("reads as its call without a file", () => {
    expect(read([chain[0]!, chain[1]!, st("s3", "forest_plot", ["pool", "s2"])])).toBeUndefined();
  });
});

describe("references", () => {
  it("is a chip only for the call's name, an earlier key and the right call", () => {
    const chip = (plan: AnalysisStep[]) => sentenceOf(plan, plan.at(-1)!)!.some((p) => "ref" in p);
    expect(chip([effects("odds_ratio"), st("s2", "pool", ["effect_sizes", "s1"])])).toBe(true);
    expect(chip([st("s2", "pool", ["effect_sizes", "s1"]), effects("odds_ratio")])).toBe(false);
    expect(chip([st("s1", "pool"), st("s2", "pool", ["effect_sizes", "s1"])])).toBe(false);
    expect(chip([st("s2", "pool", ["effect_sizes", "s2"])])).toBe(false);
  });

  it("is not one where a value merely equals a step's key", () => {
    const plan = [effects("odds_ratio"), st("s2", "not_poolable", ["effect_sizes", "s1"], ["reason", "declined"], ["row", "s1"])];
    const parts = sentenceOf(plan, plan[1]!)!;
    expect(parts.filter((p) => "ref" in p)).toHaveLength(1);
    expect(parts).toContainEqual({ code: "s1", of: "row" });
  });
});

describe("no sentence", () => {
  it("leaves a step with no template, or an unknown call, to read as its call", () => {
    expect(read([st("s1", "leave_one_out")])).toBeUndefined();
    expect(read([st("s1", "mystery", ["a", "b"])])).toBeUndefined();
  });
});
