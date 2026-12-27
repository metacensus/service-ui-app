import { Value_Kind, type AnalysisComparability, type AnalysisFilter, type AnalysisSelection, type ResultRow } from "@metacensus/library-api";
import { keeps as filterKeeps, refusal, type Role, type Rows } from "@metacensus/library-api/analysis";
import { counted } from "@metacensus/library-ui";
import { applyPatch, type SpecContent, type SpecPatch } from "../spec/model";
import type { Row, RunData } from "./model";

type StudyRows = Pick<AnalysisComparability["studies"][number], "paperId" | "rowId" | "exposedRowId" | "comparatorRowId">;

/** A row as the results hold it: the term ids its cells name, which are all the rule reads of it. */
const resultRow = (row: Row): ResultRow => ({
  entity: row.entity,
  key: row.key,
  parentKey: row.parentKey,
  cells: Object.entries(row.cells).map(([field, ids]) => ({
    field,
    values: ids.map((id) => ({ kind: Value_Kind.Term, text: "", number: "", flag: false, term: { vocabulary: "", id, printed: "" }, missing: "" })),
    evidenceKeys: [],
    derivations: [],
  })),
});

/** One paper's rows by key, a key held twice staying twice. */
export const rowsOfPaper = (data: RunData, paperId: string): Rows => {
  const rows: Rows = new Map();
  for (const row of data.rows) if (row.paperId === paperId) rows.set(row.key, [...(rows.get(row.key) ?? []), resultRow(row)]);
  return rows;
};

/** Whether a row of a paper's `rows` keeps a filter, as the API reads it. */
export const keeps = (rows: Rows, row: Row, filter: AnalysisFilter): boolean => filterKeeps(rows, resultRow(row), filter) === true;

/** Whether the selection keeps the rows a study names, as the API reads them. */
const studyKept = (data: RunData, selection: AnalysisSelection, study: StudyRows) => {
  const rows = rowsOfPaper(data, study.paperId);
  const keeps = (key: string, role: Role) => refusal(selection, rows, key, role) === "";
  return selection.counts ? keeps(study.exposedRowId, "exposed") && keeps(study.comparatorRowId, "comparator") : keeps(study.rowId, "study");
};

/** The patch of a change to the selection's clauses and filters: the change, and the studies, with their exclusions, that
 *  the new selection does not keep. */
export function selectionChange(content: SpecContent, data: RunData | undefined, change: Partial<AnalysisSelection>): { patch: SpecPatch; note?: string } {
  if (!content.selection) return { patch: {} };
  const selection = applyPatch(content, { selection: change }).selection!;
  const studies = content.comparability?.studies ?? [];
  const dropped = new Set(data ? studies.filter((study) => !studyKept(data, selection, study)).map((study) => study.paperId) : []);
  if (dropped.size === 0) return { patch: { selection: change } };
  const left = <T extends { paperId: string }>(items: T[] = []) => items.filter((item) => !dropped.has(item.paperId));
  return {
    patch: { selection: change, comparability: { studies: left(studies), exclusions: left(content.comparability?.exclusions) } },
    note: `${counted(dropped.size, "study", "studies")} dropped by the new selection.`,
  };
}
