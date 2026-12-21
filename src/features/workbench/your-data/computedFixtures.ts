import { AnalysisFilter_Operator, AnalysisSandbox_Kind, Value_Kind, type AnalysisFilter, type Result, type ResultRow, type Run, type Value } from "@metacensus/library-api";
import { FixtureBuilder, RUN, type Fixture } from "../fake/fixtures";
import { namesOf } from "../fake/papers";
import { MEMBER, TITLES } from "../studies/fixtures";

export const SPEC = "as-counts";

/** The papers' titles: the studies fixture's, and a paper whose arm rows sit in an entity that holds no count field. */
export const COUNT_TITLES = { ...TITLES, p6: "A cohort report" };

/** Each paper's name as the app reads it. */
export const COUNT_NAMES = namesOf(COUNT_TITLES);

type Options = {
  /** The `mode` of the events field; the total field is stated. */
  mode?: string;
  includeDerived?: boolean;
  /** Evidence keys on the count cells. */
  evidence?: string[];
  /** Adds p6, whose arm rows are of an entity holding neither count field. */
  cohort?: boolean;
};

const term = (vocabulary: string, id: string): Value => ({ kind: Value_Kind.Term, text: "", number: "", flag: false, term: { vocabulary, id, printed: id }, missing: "" });
const number = (n: string): Value => ({ kind: Value_Kind.Number, text: "", number: n, flag: false, missing: "" });
const keeps = (field: string, values: string[]): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });

const field = (name: string, type: string, vocabulary: string, mode: string) => ({ name, type, description: "", mode, required: false, vocabulary, printedField: "", missingReasons: [] });

/** The key of a paper's exposed or comparator arm row. */
export const armKey = (paperId: string, arm: "exposed" | "unexposed") => `${paperId}/arm/${arm}`;

const rowOf = (paperId: string, arm: "exposed" | "unexposed", entity: string, outcome: string, evidence: string[]): ResultRow => ({
  entity,
  key: armKey(paperId, arm),
  parentKey: "",
  cells: [
    { field: "outcome", values: [term("arm.outcome", outcome)], evidenceKeys: [], derivations: [] },
    { field: "arm", values: [term("arm.arm", arm)], evidenceKeys: [], derivations: [] },
    ...(entity === "arm"
      ? [
          { field: "n_events", values: [number(arm === "exposed" ? "12" : "7")], evidenceKeys: evidence, derivations: [] },
          { field: "n_total", values: [number("80")], evidenceKeys: evidence, derivations: [] },
        ]
      : []),
  ],
});

/** A topic whose spec `as-counts` pools from counts, as the contract's own example does: the exposure and the
 *  comparator share the field `arm`, each study names its two arm rows, and none names a `rowId`. p1 and p2 hold
 *  the outcome the filters keep, p5 holds another, which they drop, and the member left out p3. */
export const computedCountsFixture = ({ mode = "computed", includeDerived = false, evidence = [], cohort = false }: Options = {}): Fixture => {
  const papers = ["p1", "p2", "p3", "p5", ...(cohort ? ["p6"] : [])];
  const built = new FixtureBuilder()
    .run(RUN, { name: "Counts run", papers: Object.fromEntries(papers.map((paper) => [paper, 2])) })
    .vocabulary(RUN, "arm.outcome", ["outcome-1", "outcome-2"])
    .vocabulary(RUN, "arm.arm", ["exposed", "unexposed"])
    .spec(SPEC, { question: "Does the exposure raise the risk?", sandbox: AnalysisSandbox_Kind.StatsPython })
    .build();
  const run: Run = {
    ...built.runs[0]!,
    frames: [
      {
        version: "s001",
        sha256: "sha256:00",
        entities: [
          {
            name: "arm",
            parent: "",
            key: ["id"],
            fields: [field("outcome", "string", "arm.outcome", "stated"), field("arm", "string", "arm.arm", "stated"), field("n_events", "integer", "", mode), field("n_total", "integer", "", "stated")],
          },
          { name: "cohort", parent: "", key: ["id"], fields: [field("outcome", "string", "arm.outcome", "stated"), field("arm", "string", "arm.arm", "stated")] },
        ],
      },
    ],
  };
  const results: Result[] = built.results.map((result) => {
    const entity = result.paperId === "p6" ? "cohort" : "arm";
    const outcome = result.paperId === "p5" ? "outcome-2" : "outcome-1";
    return { ...result, rows: [rowOf(result.paperId, "exposed", entity, outcome, evidence), rowOf(result.paperId, "unexposed", entity, outcome, evidence)] };
  });
  const [base] = built.specs.filter((spec) => spec.id === SPEC).slice(-1);
  const spec = {
    ...base!,
    selection: {
      ...base!.selection!,
      schemaVersion: "s001",
      outcome: keeps("outcome", ["outcome-1"]),
      exposure: keeps("arm", ["exposed"]),
      comparator: keeps("arm", ["unexposed"]),
      includeDerived,
      filters: [],
      counts: { events: "n_events", total: "n_total" },
    },
    comparability: {
      variants: [],
      overlaps: [],
      studies: papers.map((paperId) => ({ paperId, rowId: "", why: "", acts: [MEMBER], exposedRowId: armKey(paperId, "exposed"), comparatorRowId: armKey(paperId, "unexposed") })),
      exclusions: [{ paperId: "p3", why: "Reports the same patients as the second study.", acts: [MEMBER] }],
    },
    preview: { inclusion: { papers: papers.length, candidates: papers.length * 2, studies: papers.length - 1, dropped: [] }, notPoolable: [] },
  };
  return { ...built, runs: [run], results, specs: built.specs.map((s) => (s.id === SPEC && s.revision === base!.revision ? spec : s)) };
};
