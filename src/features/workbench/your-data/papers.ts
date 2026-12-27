import { PaperFilter_Paper_Outcome, type AnalysisFilter, type AnalysisSelection, type PaperFilter_Paper } from "@metacensus/library-api";
import { CLAUSES, VALUES, armKeeps, derivedChange, fieldName, fieldOf, filtersOf, leftOutByCounts, readingOf, refusedOf, selectionKeeps, type RunData } from "./model";

/** The filters a preview of the selection sends: those the parts list reads its counts by. Without Counts the outcome,
 *  exposure, comparator and every filter, of which one row must pass them all; under Counts the outcome and every filter
 *  only, since the arms pick a study's two rows apart and may share a field, which a list of filters refuses. Empty for no
 *  filter at all; undefined when a filter names a field the schema lacks or holds a value its vocabulary refuses, which the request would be refused for. */
export function previewFilters(data: RunData, selection: AnalysisSelection | undefined): AnalysisFilter[] | undefined {
  if (!selection) return [];
  const filters = selection.counts ? [selection.outcome, ...selection.filters].filter((filter): filter is AnalysisFilter => filter !== undefined) : filtersOf(selection);
  return filters.some((filter) => !fieldOf(data, filter.field) || refusedOf(data, filter).length > 0) ? undefined : filters;
}

/** A paper of the list: whether the selection keeps it, and if not why, in words. */
export type ListedPaper = { paperId: string; kept: boolean; reason?: string };

const joined = (items: string[]): string => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** Why the preview leaves a paper out, in words naming each field by the schema's label. */
export function reasonOf(data: RunData, paper: PaperFilter_Paper): string {
  switch (paper.outcome) {
    case PaperFilter_Paper_Outcome.Filtered:
      return `No row passes ${joined(paper.droppedBy.map((name) => (fieldOf(data, name) ? fieldName(data, name) : "another filter")))}.`;
    case PaperFilter_Paper_Outcome.NoRow:
      return "Each filter keeps some of its rows, but no one row passes them all.";
    default:
      return "It has no rows at this schema version.";
  }
}

/** Why a paper the filters keep is left out of the parts list's count, first match: a count the run derived refuses this
 *  paper's rows, which Values would read; no kept row holds an arm, under Counts; or its rows pass only through values the run
 *  derived, which Values leaves out. */
function leftOutReason(data: RunData, selection: AnalysisSelection | undefined, paperId: string): string {
  const withDerived = Boolean(selection && !selection.includeDerived && selectionKeeps(data, { ...selection, includeDerived: true }).papers.includes(paperId));
  const own = { ...data, rows: data.rows.filter((row) => row.paperId === paperId) };
  if (selection && withDerived && leftOutByCounts(own, readingOf(own, selection), false, selection.counts).length > 0)
    return `Left out by Counts: its rows hold counts the run derived. ${derivedChange}`;
  const arms = selection?.counts
    ? CLAUSES.filter(([key]) => key !== "outcome" && selection[key]).filter(([key]) => !armKeeps(data, selection, key as "exposure" | "comparator").papers.includes(paperId))
    : [];
  if (arms.length > 0) return arms.map(([, label]) => `Kept by the filters, but no kept row holds the ${label}.`).join(" ");
  if (withDerived) return `Kept only through values the run derived, and Values is set to ${VALUES.reported}.`;
  return "Kept by the filters, but not counted in the studies.";
}

/** The papers the run holds, each kept or left out, and how many are kept. A paper is kept when the preview keeps it and
 *  the parts list's own count does, so the figure is the list's Studies figure; one the preview keeps and the list does
 *  not is left out for the reason the list's rule gives. With no filter the preview keeps every paper that holds a row. */
export function paperList(data: RunData, selection: AnalysisSelection | undefined, preview: PaperFilter_Paper[] | undefined): { kept: number; papers: ListedPaper[] } {
  const outcomes =
    preview ??
    [...new Set(data.rows.map((row) => row.paperId))].map((paperId): PaperFilter_Paper => ({ paperId, outcome: PaperFilter_Paper_Outcome.Kept, rowIds: [], droppedBy: [] }));
  const counted = new Set(selectionKeeps(data, selection).papers);
  const papers = outcomes.map((paper): ListedPaper => {
    if (paper.outcome !== PaperFilter_Paper_Outcome.Kept) return { paperId: paper.paperId, kept: false, reason: reasonOf(data, paper) };
    return counted.has(paper.paperId)
      ? { paperId: paper.paperId, kept: true }
      : { paperId: paper.paperId, kept: false, reason: leftOutReason(data, selection, paper.paperId) };
  });
  return { kept: papers.filter((paper) => paper.kept).length, papers };
}
