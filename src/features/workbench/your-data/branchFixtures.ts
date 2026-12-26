import { AnalysisFilter_Operator, AnalysisSandbox_Kind, Value_Kind, type AnalysisFilter, type Result, type ResultRow, type Run, type Value } from "@metacensus/library-api";
import { FixtureBuilder, RUN, type Fixture } from "../fake/fixtures";
import { MEMBER } from "../studies/fixtures";

/** The spec whose studies are arm rows read through `counts`, and the one read without it. */
export const BRANCH_COUNTS_SPEC = "as-branch-counts";
export const BRANCH_SPEC = "as-branch";

const ROLES = ["design", "setting", "outcome", "exposure", "comparator", "region", "events", "total"] as const;

/** The name each role's field takes. */
export type BranchNames = Record<(typeof ROLES)[number], string>;

export const BRANCH_FIELDS: BranchNames = { design: "design", setting: "setting", outcome: "outcome", exposure: "exposure", comparator: "comparator", region: "region", events: "n_events", total: "n_total" };

/** Names a schema gives its fields when none is named after a role. */
export const BRANCH_OTHER_FIELDS: BranchNames = { design: "protocol", setting: "ward", outcome: "endpoint", exposure: "agent", comparator: "control", region: "country", events: "cases", total: "persons" };

const PAPERS = ["p1", "p2", "p3"];

/** The entity each role's field sits on: `study` holds the design, `group` the setting, the `arm`s the outcome, the two
 *  clauses and the counts, and `site`, which sits beside `arm` under `group`, the region. */
const ENTITY: Record<(typeof ROLES)[number], string> = { design: "study", setting: "group", outcome: "arm", exposure: "arm", comparator: "arm", region: "site", events: "arm", total: "arm" };

const term = (vocabulary: string, id: string): Value => ({ kind: Value_Kind.Term, text: "", number: "", flag: false, term: { vocabulary, id, printed: id }, missing: "" });
const number = (n: string): Value => ({ kind: Value_Kind.Number, text: "", number: n, flag: false, missing: "" });
const keeps = (field: string, values: string[]): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });

const VALUES: Record<string, string[]> = {
  design: ["cohort", "trial"],
  setting: ["inpatient", "outpatient"],
  outcome: ["toxicity", "response"],
  exposure: ["variant", "other"],
  comparator: ["wild type", "placebo"],
  region: ["EU", "US"],
};

/** The key of a paper's row of an entity: its arms are `exposed` and `unexposed`. */
export const branchKey = (paperId: string, entity: string, arm = "") => `${paperId}/${entity}${arm && `/${arm}`}`;

/** A run whose frame nests `study` → `group` → `arm`, with `site` beside `arm` under `group`. Every vocabulary field holds
 *  one entry set and the arms hold two counts; each paper has a row of each entity and two arm rows, which hold the
 *  outcome, exposure and comparator the specs keep. Two specs filter on the region, which sits on `site`, beside the rows
 *  their studies name: `as-branch-counts` reads its studies' arms through `counts`, and `as-branch` reads each study's one
 *  arm row. Every field is renamed by `names`. */
export const branchFixture = (names: BranchNames = BRANCH_FIELDS): Fixture => {
  const vocabulary = (role: (typeof ROLES)[number]) => `branch.${names[role]}`;
  const built = new FixtureBuilder()
    .run(RUN, { name: "Branch run", papers: Object.fromEntries(PAPERS.map((paper) => [paper, 5])) })
    .vocabulary(RUN, vocabulary("design"), VALUES.design!)
    .vocabulary(RUN, vocabulary("setting"), VALUES.setting!)
    .vocabulary(RUN, vocabulary("outcome"), VALUES.outcome!)
    .vocabulary(RUN, vocabulary("exposure"), VALUES.exposure!)
    .vocabulary(RUN, vocabulary("comparator"), VALUES.comparator!)
    .vocabulary(RUN, vocabulary("region"), VALUES.region!)
    .spec(BRANCH_COUNTS_SPEC, { question: "Does the variant raise toxicity?", sandbox: AnalysisSandbox_Kind.StatsPython })
    .spec(BRANCH_SPEC, { question: "Does the variant raise toxicity, per row?", sandbox: AnalysisSandbox_Kind.StatsPython })
    .build();
  const isCount = (role: (typeof ROLES)[number]) => ["events", "total"].includes(role);
  const field = (role: (typeof ROLES)[number]) => ({
    name: names[role],
    type: isCount(role) ? "integer" : "string",
    description: "",
    mode: "stated",
    required: false,
    vocabulary: isCount(role) ? "" : vocabulary(role),
    printedField: "",
    missingReasons: [],
  });
  const entity = (name: string, parent: string) => ({ name, parent, key: ["id"], fields: ROLES.filter((role) => ENTITY[role] === name).map(field) });
  const run: Run = {
    ...built.runs[0]!,
    frames: [{ version: "s001", sha256: "sha256:00", entities: [entity("study", ""), entity("group", "study"), entity("arm", "group"), entity("site", "group")] }],
  };
  const row = (paperId: string, name: string, parentKey: string, key: string, roles: (typeof ROLES)[number][], cells: Value[]): ResultRow => ({
    entity: name,
    key,
    parentKey,
    cells: roles.map((role, i) => ({ field: names[role], values: [cells[i]!], evidenceKeys: [], derivations: [] })),
  });
  const results: Result[] = built.results.map((result) => {
    const paperId = result.paperId;
    const study = branchKey(paperId, "study");
    const group = branchKey(paperId, "group");
    const arm = (side: string): ResultRow =>
      row(paperId, "arm", group, branchKey(paperId, "arm", side), ["outcome", "exposure", "comparator", "events", "total"], [
        term(vocabulary("outcome"), "toxicity"),
        term(vocabulary("exposure"), "variant"),
        term(vocabulary("comparator"), "wild type"),
        number(side === "exposed" ? "12" : "7"),
        number("80"),
      ]);
    return {
      ...result,
      rows: [
        row(paperId, "study", "", study, ["design"], [term(vocabulary("design"), "trial")]),
        row(paperId, "group", study, group, ["setting"], [term(vocabulary("setting"), "inpatient")]),
        arm("exposed"),
        arm("unexposed"),
        row(paperId, "site", group, branchKey(paperId, "site"), ["region"], [term(vocabulary("region"), paperId === "p3" ? "US" : "EU")]),
      ],
    };
  });
  const selection = (counts: boolean) => ({
    schemaVersion: "s001",
    outcome: keeps(names.outcome, ["toxicity"]),
    exposure: keeps(names.exposure, ["variant"]),
    comparator: keeps(names.comparator, ["wild type"]),
    includeDerived: false,
    filters: [keeps(names.region, ["EU"])],
    ...(counts && { counts: { events: names.events, total: names.total } }),
  });
  return {
    ...built,
    runs: [run],
    results,
    specs: built.specs.map((spec) => {
      const counts = spec.id === BRANCH_COUNTS_SPEC;
      return {
        ...spec,
        selection: { ...spec.selection!, ...selection(counts) },
        comparability: {
          variants: [],
          overlaps: [],
          exclusions: [],
          studies: PAPERS.map((paperId) => ({
            paperId,
            why: "",
            acts: [MEMBER],
            rowId: counts ? "" : branchKey(paperId, "arm", "exposed"),
            exposedRowId: counts ? branchKey(paperId, "arm", "exposed") : "",
            comparatorRowId: counts ? branchKey(paperId, "arm", "unexposed") : "",
          })),
        },
        preview: { inclusion: { papers: PAPERS.length, candidates: PAPERS.length * 2, studies: PAPERS.length, dropped: [] }, notPoolable: [] },
      };
    }),
  };
};
