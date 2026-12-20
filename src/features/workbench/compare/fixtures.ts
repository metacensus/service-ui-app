import { AnalysisSpec_Change_Kind, AnalysisSpec_Part, type AnalysisSpec } from "@metacensus/library-api";
import { FixtureBuilder, RUN, type Fixture } from "../fake/fixtures";
import { namesOf } from "../fake/papers";

export const SPEC = "as-compare";

/** The papers of the fixture, each with the title the papers read gives it. */
export const TITLES = {
  "paper-1": "Nadir toxicity after fluorouracil",
  "paper-2": "Dose-limiting events in a cohort",
  "paper-3": "A second report of one cohort",
};

/** Each paper's name as the app reads it. */
export const NAMES = namesOf(TITLES);

/** What each revision after the first writes over the one before it, with the changes the server records; each holds the ones before it. */
const REVISED: Record<number, (spec: AnalysisSpec) => AnalysisSpec> = {
  2: (spec) => ({
    ...spec,
    comparability: { ...spec.comparability!, exclusions: [{ paperId: "paper-3", why: "Reports the same patients.", acts: [] }] },
    plan: [{ step: "s1", call: "pool", params: [{ name: "method", value: "fixed_effect" }], why: "" }],
    changes: [
      { part: AnalysisSpec_Part.Exclusion, key: "paper-3", kind: AnalysisSpec_Change_Kind.Added },
      { part: AnalysisSpec_Part.Step, key: "s1", kind: AnalysisSpec_Change_Kind.Changed },
    ],
  }),
  3: (spec) => ({
    ...spec,
    question: "Does the variant raise toxicity in adults?",
    changes: [{ part: AnalysisSpec_Part.Question, key: "", kind: AnalysisSpec_Change_Kind.Changed }],
  }),
};

/** A spec at its third revision with three results: Result 1 from revision 1,
 *  pooling three papers by random effects; Result 2 from revision 2, which
 *  excludes the third paper and pools by fixed effects; and Result 3 from
 *  revision 2 too, not poolable. The third revision is not yet run. */
export const compareFixture = (): Fixture => {
  const built = new FixtureBuilder()
    .run(RUN, { name: "PLUGS2 run 1", papers: { "paper-1": 1, "paper-2": 1, "paper-3": 1 }, fields: ["outcome", "exposure", "comparator"] })
    .spec(SPEC, { question: "Does the variant raise toxicity?", revision: 3, confirmed: true })
    .analysis("c1", SPEC, "Complete", { specRevision: 1, recorded: "2026-03-02T12:00:00Z" })
    .analysis("c2", SPEC, "Complete", {
      specRevision: 2,
      recorded: "2026-03-03T12:00:00Z",
      studies: ["paper-1", "paper-2"].map((paperId) => ({ paperId, rowId: `${paperId}-0` })),
    })
    .analysis("c3", SPEC, "NotPoolable", { specRevision: 2, recorded: "2026-03-04T12:00:00Z" })
    .build();
  const specs = built.specs.map((spec) =>
    Object.entries(REVISED).reduce((revised, [at, revise]) => (spec.revision >= Number(at) ? revise(revised) : revised), spec),
  );
  return { ...built, specs };
};
