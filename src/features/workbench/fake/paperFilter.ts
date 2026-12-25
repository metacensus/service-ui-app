import {
  AnalysisFilter_Operator,
  PaperFilter_Paper_Outcome,
  type AnalysisFilter,
  type PaperFilter,
  type PaperFilter_Paper,
  type PaperFilterPreviewRequest,
  type Run,
} from "@metacensus/library-api";
import { dataOf, fieldOf, type Row } from "../your-data/model";
import { keeps } from "../your-data/drops";
import { TOPIC, type Fixture } from "./fixtures";

/** The contract's refusals of a preview, as a status and a code. */
export type Refusal = { status: 400 | 422; code: "paper_filter_invalid" | "invalid_content"; error: string };

/** The contract's rules of a list of filters: each has an operator and a value, and a field appears once. */
const malformed = (filters: readonly AnalysisFilter[]): string | undefined => {
  const seen = new Set<string>();
  for (const filter of filters) {
    if (filter.operator === AnalysisFilter_Operator.Unspecified) return `The filter on ${filter.field} sets no operator.`;
    if (filter.values.length === 0) return `The filter on ${filter.field} holds no value.`;
    if (seen.has(filter.field)) return `The field ${filter.field} appears twice.`;
    seen.add(filter.field);
  }
  return undefined;
};

/** What a preview answers for `request` over the fixture's run: each paper the run holds, in the order its results are held,
 *  with the outcome the contract names. A row passes a filter by the row rule `drops.ts` holds, derived values counted. */
export function previewPaperFilter(fixture: Fixture, request: PaperFilterPreviewRequest): PaperFilter | Refusal {
  const invalid = malformed(request.filters);
  if (invalid) return { status: 400, code: "paper_filter_invalid", error: invalid };
  const run: Run | undefined = fixture.runs.find((held) => held.id === request.runId);
  const results = fixture.results.filter((result) => result.runId === request.runId);
  if (!run || !run.frames.some((frame) => frame.version === request.schemaVersion))
    return { status: 422, code: "invalid_content", error: "The run holds no such schema version." };
  const data = dataOf(
    run,
    request.schemaVersion,
    fixture.vocabularies.filter((vocabulary) => vocabulary.runId === run.id),
    results,
  );
  for (const filter of request.filters) {
    const field = fieldOf(data, filter.field);
    if (!field) return { status: 422, code: "invalid_content", error: `The schema holds no field ${filter.field}.` };
    const listed = new Set((data.vocabularies[field.vocabulary] ?? []).map(([id]) => id));
    const unlisted = field.vocabulary !== "" && filter.values.find((id) => !listed.has(id));
    if (unlisted) return { status: 422, code: "invalid_content", error: `The vocabulary of ${filter.field} holds no ${unlisted}.` };
  }
  const paperIds = [...new Set(results.map((result) => result.paperId))];
  const papers = paperIds.map((paperId): PaperFilter_Paper => {
    const rows = data.rows.filter((row) => row.paperId === paperId);
    if (rows.length === 0) return { paperId, outcome: PaperFilter_Paper_Outcome.NoResult, rowIds: [], droppedBy: [] };
    const byKey = new Map<string, Row>(rows.map((row) => [row.key, row]));
    const passing = (filter: AnalysisFilter) => rows.filter((row) => keeps(data, byKey, row, filter));
    const droppedBy = request.filters.filter((filter) => passing(filter).length === 0).map((filter) => filter.field);
    if (droppedBy.length > 0) return { paperId, outcome: PaperFilter_Paper_Outcome.Filtered, rowIds: [], droppedBy };
    const kept = rows.filter((row) => request.filters.every((filter) => keeps(data, byKey, row, filter)));
    return kept.length > 0
      ? { paperId, outcome: PaperFilter_Paper_Outcome.Kept, rowIds: kept.map((row) => row.key), droppedBy: [] }
      : { paperId, outcome: PaperFilter_Paper_Outcome.NoRow, rowIds: [], droppedBy: [] };
  });
  return {
    id: "",
    topicId: TOPIC,
    revision: 0,
    userId: "",
    name: "",
    runId: request.runId,
    approvedRevision: 0,
    schemaVersion: request.schemaVersion,
    filters: request.filters,
    papers,
  };
}
