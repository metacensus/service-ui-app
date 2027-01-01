import { AnalysisSandbox_Kind, AnalysisSpec_Part } from "@metacensus/library-api";
import type { AnalysisSpecChange } from "@metacensus/library-ui";
import { FixtureBuilder, type Fixture } from "../fake/fixtures";

/** One confirmed spec, `as1`, whose plan is the five-call chain, then a step with no sentence, each with its why. */
export const stepsFixture = (): Fixture => {
  const fixture = new FixtureBuilder()
    .run("run-1", { papers: { "paper-1": 2 }, fields: ["outcome"] })
    .spec("as1", { question: "Risk by dose", confirmed: true, sandbox: AnalysisSandbox_Kind.StatsPython })
    .build();
  return {
    ...fixture,
    specs: fixture.specs.map((spec) => ({
      ...spec,
      plan: [
        {
          step: "s1",
          call: "effect_sizes",
          params: [
            { name: "input", value: "input.csv" },
            { name: "measure", value: "odds_ratio" },
          ],
          why: "The studies report counts, so a ratio puts them on one scale.",
        },
        {
          step: "s2",
          call: "not_poolable",
          params: [
            { name: "effect_sizes", value: "s1" },
            { name: "reason", value: "declined" },
            { name: "row", value: "study 2" },
          ],
          why: "One study asked to be left out.",
        },
        {
          step: "s3",
          call: "pool",
          params: [
            { name: "effect_sizes", value: "s1" },
            { name: "method", value: "random_effects" },
            { name: "tau_squared", value: "reml" },
          ],
          why: "Studies differ in dose, so effects are not assumed equal.",
        },
        { step: "s4", call: "heterogeneity", params: [{ name: "pool", value: "s3" }], why: "Shows how far the studies disagree." },
        {
          step: "s5",
          call: "forest_plot",
          params: [
            { name: "pool", value: "s3" },
            { name: "file", value: "plot.svg" },
          ],
          why: "A picture of every study beside the estimate.",
        },
        { step: "s6", call: "leave_one_out", params: [], why: "Shows whether one study drives the estimate." },
      ],
    })),
  };
};

/** The change a proposal makes to step `s2`. */
export const changedStep: AnalysisSpecChange[] = [{ part: AnalysisSpec_Part.Step, key: "s6", kind: "Changed" }];
