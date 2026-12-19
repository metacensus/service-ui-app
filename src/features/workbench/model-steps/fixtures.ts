import { AnalysisSandbox_Kind, AnalysisSpec_Change_Kind, AnalysisSpec_Part } from "@metacensus/library-api";
import { FixtureBuilder, type Fixture } from "../fake/fixtures";

/** One confirmed spec, `as1`, whose plan has two steps with their whys. */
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
        { step: "s1", call: "pool", params: [{ name: "method", value: "random_effects" }], why: "Studies differ in dose, so effects are not assumed equal." },
        { step: "s2", call: "leave_one_out", params: [], why: "Shows whether one study drives the estimate." },
      ],
    })),
  };
};

/** The change a proposal makes to step `s2`. */
export const changedStep = [{ part: AnalysisSpec_Part.Step, key: "s2", kind: AnalysisSpec_Change_Kind.Changed }];
