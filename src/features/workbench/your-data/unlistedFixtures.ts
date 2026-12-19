import { AnalysisFilter_Operator, Value_Kind, type AnalysisFilter, type AnalysisSelection, type Vocabulary_Retired } from "@metacensus/library-api";
import type { Fixture } from "../fake/fixtures";
import { yourDataFixture } from "./fixtures";

/** The specs of `unlistedFixture`, each holding one value the API refuses. */
export const UNLISTED_SPECS = { tox: "as-tox", ward: "as-ward", home: "as-home" } as const;

/** Each row the fixture changes, by key, with the field and the id it holds there. */
const HELD: [string, string, string][] = [
  ["paper-2-1", "outcome", "tox"],
  ["paper-3-1", "outcome", "tox"],
  ["paper-1-2", "setting", "ward"],
  ["paper-2-2", "setting", "home"],
];

const retired = (oldId: string, replacedBy: string): Vocabulary_Retired => ({
  oldId,
  reason: replacedBy ? "duplicate" : "erroneous",
  version: "v001",
  replacedBy,
  consider: [],
  targetField: "",
  migrationRule: "",
});

const RETIRED: Record<string, Vocabulary_Retired[]> = {
  "finding.outcome": [retired("tox", "toxicity")],
  "finding.setting": [retired("ward", "")],
};

const keeps = (field: string, values: string[]): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });

const SELECTIONS: Record<string, (selection: AnalysisSelection) => AnalysisSelection> = {
  [UNLISTED_SPECS.tox]: (selection) => ({ ...selection, outcome: keeps("outcome", ["tox"]) }),
  [UNLISTED_SPECS.ward]: (selection) => ({ ...selection, filters: [keeps("setting", ["ward", "outpatient"])] }),
  [UNLISTED_SPECS.home]: (selection) => ({ ...selection, filters: [keeps("setting", ["home"])] }),
};

/** The Your data fixture with ids its vocabularies do not list: two rows hold the outcome "tox", retired and replaced by
 *  "toxicity", one the setting "ward", retired with no replacement, and one the setting "home", which no vocabulary
 *  held. Beside as2 are a spec of as2's revisions per id: `as-tox` keeps the outcome "tox", `as-ward` the settings
 *  "ward" and "outpatient", and `as-home` the setting "home" alone. */
export const unlistedFixture = (): Fixture => {
  const base = yourDataFixture();
  const as2 = base.specs.filter((spec) => spec.id === "as2");
  return {
    ...base,
    vocabularies: base.vocabularies.map((v) => ({ ...v, retired: RETIRED[v.name] ?? [] })),
    results: base.results.map((result) => ({
      ...result,
      rows: result.rows.map((row) => ({
        ...row,
        cells: row.cells.map((cell) => {
          const id = HELD.find(([key, field]) => key === row.key && field === cell.field)?.[2];
          return id === undefined ? cell : { ...cell, values: [{ ...cell.values[0]!, kind: Value_Kind.Term, term: { vocabulary: `finding.${cell.field}`, id, printed: id } }] };
        }),
      })),
    })),
    specs: [
      ...base.specs,
      ...Object.entries(SELECTIONS).flatMap(([id, select]) => as2.map((spec) => ({ ...spec, id, selection: spec.selection && select(spec.selection) }))),
    ],
  };
};
