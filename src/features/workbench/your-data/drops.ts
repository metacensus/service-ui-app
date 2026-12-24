import { AnalysisFilter_Operator, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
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

/** Whether `filter` keeps a row: `In` where its value holds one of the values, `NotIn` where it holds none. */
const keeps = (data: RunData, byKey: Map<string, Row>, row: Row, filter: AnalysisFilter) => {
  const hit = valueOf(data, byKey, row, filter.field).some((id) => filter.values.includes(id));
  return filter.operator === AnalysisFilter_Operator.NotIn ? !hit : hit;
};

type StudyRows = { rowId: string; exposedRowId: string; comparatorRowId: string };

/** Whether the selection keeps a study's rows. Without `counts` the study's row must be kept by the outcome, both arms and
 *  every filter; under `counts` its exposed row by the outcome, the exposure and every filter, and its comparator row by
 *  the outcome, the comparator and every filter. A row the run does not hold is not judged. */
const studyKept = (data: RunData, byKey: Map<string, Row>, selection: AnalysisSelection, study: StudyRows) => {
  const shared = [selection.outcome, ...selection.filters];
  const reads: [string, (AnalysisFilter | undefined)[]][] = selection.counts
    ? [
        [study.exposedRowId, [...shared, selection.exposure]],
        [study.comparatorRowId, [...shared, selection.comparator]],
      ]
    : [[study.rowId, [...shared, selection.exposure, selection.comparator]]];
  return reads.every(([key, filters]) => {
    const row = byKey.get(key);
    return !row || filters.every((filter) => !filter || keeps(data, byKey, row, filter));
  });
};

/** What a change of the selection's clauses and filters writes over `content`, which is what the write before it left: the
 *  change, and the spec's studies and exclusions without each study the new selection does not keep, judged by its rows in
 *  `data`. The note says how many studies went. */
export function selectionChange(content: SpecContent, data: RunData | undefined, change: Partial<AnalysisSelection>): { patch: SpecPatch; note?: string } {
  const selection = applyPatch(content, { selection: change }).selection;
  const studies = content.comparability?.studies ?? [];
  if (!data || !selection) return { patch: { selection: change } };
  const byKey = new Map(data.rows.map((row) => [row.key, row]));
  const dropped = new Set(studies.filter((study) => !studyKept(data, byKey, selection, study)).map((study) => study.paperId));
  if (dropped.size === 0) return { patch: { selection: change } };
  const left = <T extends { paperId: string }>(items: T[] = []) => items.filter((item) => !dropped.has(item.paperId));
  return {
    patch: { selection: change, comparability: { studies: left(studies), exclusions: left(content.comparability?.exclusions) } },
    note: `${counted(dropped.size, "study", "studies")} dropped: the new selection does not keep ${dropped.size === 1 ? "its rows" : "their rows"}.`,
  };
}
