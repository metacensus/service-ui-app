import { AnalysisFilter_Operator, AnalysisMeasure_Kind, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { slotFilter, type Field, type RunData, type Row, type Slot } from "./model";

const VOCABULARIES: Record<string, string[]> = {
  result: ["ripe", "unripe", "rotten"],
  arm: ["Arm A", "Arm B"],
  group: ["Group 1", "Group 2"],
  colour: ["red", "green", "yellow", "purple"],
};

const field = (name: string): Field => ({ name, type: "string", entity: "study", description: "", required: false, derived: false, vocabulary: name });

/** Twelve rows over four papers, each holding a result, an arm, a group and a colour; the purple ones are four of the twelve. */
const rows: Row[] = Array.from({ length: 12 }, (_, i) => ({
  paperId: `paper-${(i % 4) + 1}`,
  entity: "study",
  key: `row-${i + 1}`,
  parentKey: "",
  cells: {
    result: [VOCABULARIES.result![i % 3]!],
    arm: [VOCABULARIES.arm![i % 2]!],
    group: [VOCABULARIES.group![i % 3 === 0 ? 0 : 1]!],
    colour: [VOCABULARIES.colour![i % 4]!],
  },
}));

/** The number field of `partsData(true)`: row i holds i, and row 12 holds none. */
export const WEIGHT = "weight_kg";

/** A run of fruit and colours, neutral of any field; with `weighed`, each row but the last also holds a number. */
export const partsData = (weighed = false): RunData => ({
  parents: { study: "" },
  fields: [...Object.keys(VOCABULARIES).map(field), ...(weighed ? [{ ...field(WEIGHT), type: "integer", vocabulary: "" }] : [])],
  countFields: weighed ? [WEIGHT] : [],
  rows: weighed ? rows.map((row, i) => (i === rows.length - 1 ? row : { ...row, numbers: { [WEIGHT]: [i + 1] } })) : rows,
  vocabularies: Object.fromEntries(Object.entries(VOCABULARIES).map(([name, ids]) => [name, ids.map((id): [string, string] => [id, id])])),
  terms: runTerms({ vocabularies: Object.entries(VOCABULARIES).map(([name, ids]) => ({ name, entries: ids.map((id) => ({ id, label: id })), retired: [] })) }),
});

const keeps = (field: string, values: string[], operator = AnalysisFilter_Operator.In): AnalysisFilter => ({ field, operator, values, acts: [] });

/** The question over `partsData`: ripe results, Arm A against Group 1, three colours kept. */
export const partsSelection = (): AnalysisSelection => ({
  runId: "run-1",
  schemaVersion: "s001",
  outcome: keeps("result", ["ripe"]),
  exposure: keeps("arm", ["Arm A"]),
  comparator: keeps("group", ["Group 1"]),
  filters: [keeps("colour", ["red", "green", "yellow"])],
  measure: AnalysisMeasure_Kind.OddsRatio,
  includeDerived: false,
  tally: "",
});

/** The props of a panel left as it opened. */
export const atRest = (selection: AnalysisSelection | undefined, slot: Slot) => ({
  opened: slotFilter(selection, slot),
  working: slotFilter(selection, slot),
  onWorking: () => {},
  onDone: () => {},
});
