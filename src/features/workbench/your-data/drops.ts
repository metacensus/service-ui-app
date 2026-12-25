import { AnalysisFilter_Operator, type AnalysisComparability, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import { counted } from "@metacensus/library-ui";
import { applyPatch, type SpecContent, type SpecPatch } from "../spec/model";
import { chainOf, fieldOf, idsOf, type Row, type RunData } from "./model";

/** The entries a row's value for a field holds, as the API reads them: the vocabulary entries its own cells name, else
 *  those of the nearest ancestor that names one. */
const valueOf = (data: RunData, byKey: Map<string, Row>, row: Row, name: string): string[] => {
  const field = fieldOf(data, name);
  const listed = new Set((data.vocabularies[field?.vocabulary ?? ""] ?? []).map(([id]) => id));
  for (const at of chainOf(byKey, row)) {
    const ids = idsOf(at, field, true).filter((id) => listed.has(id));
    if (ids.length > 0) return ids;
  }
  return [];
};

/** Whether a row keeps a filter: the entries its value holds are among the filter's, or for a `NotIn` are not. */
export const keeps = (data: RunData, byKey: Map<string, Row>, row: Row, filter: AnalysisFilter) => {
  const hit = valueOf(data, byKey, row, filter.field).some((id) => filter.values.includes(id));
  return filter.operator === AnalysisFilter_Operator.NotIn ? !hit : hit;
};

type StudyRows = Pick<AnalysisComparability["studies"][number], "paperId" | "rowId" | "exposedRowId" | "comparatorRowId">;

/** Whether the selection keeps the rows a study names, each looked up among its own paper's rows. */
const studyKept = (data: RunData, selection: AnalysisSelection, study: StudyRows) => {
  const byKey = new Map(data.rows.filter((row) => row.paperId === study.paperId).map((row) => [row.key, row]));
  const shared = [selection.outcome, ...selection.filters];
  const reads: [string, (AnalysisFilter | undefined)[]][] = selection.counts
    ? [
        [study.exposedRowId, [...shared, selection.exposure]],
        [study.comparatorRowId, [...shared, selection.comparator]],
      ]
    : [[study.rowId, [...shared, selection.exposure, selection.comparator]]];
  return reads.every(([key, filters]) => {
    const row = byKey.get(key);
    return row !== undefined && filters.every((filter) => !filter || keeps(data, byKey, row, filter));
  });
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
