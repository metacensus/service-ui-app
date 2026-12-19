import { AnalysisFilter_Operator, AnalysisSandbox_Kind, Value_Kind, type AnalysisFilter, type Value } from "@metacensus/library-api";
import { FixtureBuilder, RUN, type Fixture } from "../fake/fixtures";

const term = (vocabulary: string, id: string): Value => ({
  kind: Value_Kind.Term,
  text: "",
  number: "",
  flag: false,
  term: { vocabulary, id, printed: id },
  missing: "",
});

const ROLES = ["outcome", "exposure", "comparator", "setting", "region"] as const;

/** The fields every row holds, by role: the three clauses' and two more. */
export type Roles = Record<(typeof ROLES)[number], string>;

export const CLAUSE_FIELDS: Roles = { outcome: "outcome", exposure: "exposure", comparator: "comparator", setting: "setting", region: "region" };

/** Names a schema gives its fields when none is named after a clause. */
export const OTHER_FIELDS: Roles = { ...CLAUSE_FIELDS, outcome: "outcome_clean", exposure: "variant", comparator: "arm" };

/** Each row of the run: its paper, then the entry ids of its fields in the order of `ROLES`. `region` is held by one row of eight. */
const ROWS: [string, string, string, string, string, string?][] = [
  ["paper-1", "toxicity", "variant", "wild type", "inpatient", "EU"],
  ["paper-1", "toxicity", "variant", "wild type", "inpatient"],
  ["paper-1", "response", "variant", "wild type", "inpatient"],
  ["paper-2", "toxicity", "variant", "wild type", "outpatient"],
  ["paper-2", "response", "variant", "wild type", "outpatient"],
  ["paper-2", "response", "variant", "wild type", "outpatient"],
  ["paper-3", "toxicity", "variant", "wild type", "inpatient"],
  ["paper-3", "response", "other", "wild type", "inpatient"],
];

const DESCRIPTIONS: Record<(typeof ROLES)[number], [string, boolean]> = {
  outcome: ["What happened to the patient.", true],
  exposure: ["What the patient was exposed to.", true],
  comparator: ["What the exposure is compared with.", true],
  setting: ["Where the patient was treated.", false],
  region: ["Where the study ran.", false],
};

const keeps = (field: string, values: string[]): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });

/** The sample fixture's run, with a schema of vocabulary-backed fields, one
 *  sparse, and the rows `ROWS` gives it, at the schema version its specs name,
 *  plus one result of an older version. Its spec `as2` keeps toxicity of the
 *  variant against the wild type, which keeps four of the eight rows and three
 *  of the three studies. `names` renames the fields, and `counts` adds an integer field of each name to the entity. */
export const yourDataFixture = (names: Roles = CLAUSE_FIELDS, counts: string[] = []): Fixture => {
  const vocabulary = (role: (typeof ROLES)[number]) => `finding.${names[role]}`;
  const built = new FixtureBuilder()
    .run(RUN, { name: "PLUGS2 run 1", papers: { "paper-1": 3, "paper-2": 3, "paper-3": 2 }, fields: Object.values(names) })
    .vocabulary(RUN, vocabulary("outcome"), ["toxicity", "response", "survival"])
    .vocabulary(RUN, vocabulary("exposure"), ["variant", "other"])
    .vocabulary(RUN, vocabulary("comparator"), ["wild type", "placebo"])
    .vocabulary(RUN, vocabulary("setting"), ["inpatient", "outpatient"])
    .vocabulary(RUN, vocabulary("region"), ["EU", "US"])
    .spec("as1", { question: "Does the variant raise toxicity?" })
    .spec("as2", { question: "Risk by dose", revision: 3, confirmed: true, sandbox: AnalysisSandbox_Kind.StatsPython })
    .build();
  const results = built.results.map((result) => ({
    ...result,
    rows: result.rows.map((row, i) => {
      const held = ROWS.filter(([paper]) => paper === result.paperId)[i]!.slice(1);
      return {
        ...row,
        cells: ROLES.flatMap((role, at) =>
          held[at] === undefined ? [] : [{ field: names[role], values: [term(vocabulary(role), held[at]!)], evidenceKeys: [], derivations: [] }],
        ),
      };
    }),
  }));
  return {
    ...built,
    runs: built.runs.map((run) => ({
      ...run,
      frames: run.frames.map((frame) => ({
        ...frame,
        entities: frame.entities.map((entity) => ({
          ...entity,
          fields: entity.fields.map((field) => {
            const role = ROLES.find((r) => names[r] === field.name)!;
            const [description, required] = DESCRIPTIONS[role];
            return { ...field, description, required, vocabulary: vocabulary(role) };
          }).concat(counts.map((name) => ({ name, type: "integer", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", missingReasons: [] }))),
        })),
      })),
    })),
    results: [...results, { ...results[0]!, id: `${RUN}-paper-0`, paperId: "paper-0", schemaVersion: "s000" }],
    specs: built.specs.map((spec) => ({
      ...spec,
      selection: spec.selection && {
        ...spec.selection,
        schemaVersion: "s001",
        outcome: keeps(names.outcome, ["toxicity"]),
        exposure: keeps(names.exposure, ["variant"]),
        comparator: keeps(names.comparator, ["wild type"]),
      },
    })),
  };
};
