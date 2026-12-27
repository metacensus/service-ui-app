import { latestSealed, runFieldNames, runTerms, type Evidence, type Place, type RunTerms } from "@metacensus/library-ui";
import type { PdfSource } from "@metacensus/library-ui/pdf";
import {
  ApiError,
  ResultEvidence_Kind,
  type Result,
  type ResultCell,
  type ResultRow,
  type ResultSummary,
  type ReviewItem,
  type ReviewSet,
  type Run,
  type RunFrame_Entity,
  type Vocabulary,
} from "@metacensus/library-api";
import { cellEvidenceKeys } from "@/lib/cellEvidence";
import { formatDateTime } from "@/lib/date";

/** A field a later frame drops still resolves: an entity's fields join by name across frames. */
export function runEntities(run: Run): RunFrame_Entity[] {
  const entities = new Map<string, RunFrame_Entity>();
  const seen = new Set<string>();
  for (const frame of run.frames) {
    if (seen.has(frame.sha256)) continue;
    seen.add(frame.sha256);
    for (const entity of frame.entities) {
      const held = entities.get(entity.name);
      const fields = new Map((held?.fields ?? []).map((field) => [field.name, field]));
      for (const field of entity.fields) fields.set(field.name, field);
      entities.delete(entity.name);
      entities.set(entity.name, { ...held, ...entity, fields: [...fields.values()] });
    }
  }
  return [...entities.values()];
}

/** The `paperId` of the review set that holds the items spanning papers. */
const RUN_WIDE = "";

export type RunResultsData = {
  run: Run;
  result: Result | null;
  paperItems: ReviewItem[];
  runWideItems: ReviewItem[];
};

/** Why no run is selected: the topic has no run, none is sealed, or the address names an id the topic lacks. */
export type NoRunWhy = "none" | "unsealed" | "unknown";

export type RunSelection = { run: Run | null; why?: NoRunWhy };

/** The run `runId` names, sealed or not, or without one the most recently recorded sealed run; `why` says what is missing when `run` is null. */
export function runSelection(runs: Run[], runId?: string): RunSelection {
  const run = runId ? (runs.find((r) => r.id === runId) ?? null) : latestSealed(runs);
  if (run) return { run };
  if (runId) return { run, why: "unknown" };
  return { run, why: runs.length > 0 ? "unsealed" : "none" };
}

export const runLabel = (run: Pick<Run, "name" | "recorded">): string => (run.recorded ? `${run.name}, ${formatDateTime(run.recorded)}` : run.name);

const recordedAt = (r: { recorded?: string }) => Date.parse(r.recorded ?? "") || 0;

const newestFirst = <T extends { recorded?: string }>(records: readonly T[]) =>
  [...records].sort((a, b) => recordedAt(b) - recordedAt(a));

/** The run picker's runs, each newest first: the named runs, then the earlier loads a raw archive path names. */
export function pickerRuns(runs: Run[]): { named: Run[]; earlier: Run[] } {
  const newest = newestFirst(runs);
  return { named: newest.filter((r) => !r.name.includes("/")), earlier: newest.filter((r) => r.name.includes("/")) };
}

export const resultsPapers = (summaries: ResultSummary[]): string[] => [...new Set(summaries.map((r) => r.paperId))];

export type ResultsEntry = { paperId: string; name: string };

export const resultsIndex = (paperIds: string[], name: (paperId: string) => string): ResultsEntry[] =>
  paperIds.map((paperId) => ({ paperId, name: name(paperId) }));

const nameOrder = new Intl.Collator(undefined, { numeric: true });

/** The entries in the order the index's Paper column shows them, which is `DataTable`'s: its numeric collator, so the two must agree; the run's own order when no sort is chosen. */
export function sortedEntries(entries: ResultsEntry[], sort: "ascending" | "descending" | undefined): ResultsEntry[] {
  if (!sort) return entries;
  const sign = sort === "descending" ? -1 : 1;
  return [...entries].sort((a, b) => sign * nameOrder.compare(a.name, b.name));
}

export function runResultsData(run: Run, result: Result | null, sets: ReviewSet[], paperId: string): RunResultsData {
  const selectedItems = (setPaper: string) =>
    sets.filter((s) => s.paperId === setPaper).flatMap((s) => s.reviewItems.filter((i) => i.selected));
  return { run, result, paperItems: selectedItems(paperId), runWideItems: selectedItems(RUN_WIDE) };
}

export const runResultsUnavailable = (error: unknown) =>
  error instanceof ApiError && ["unimplemented", "unavailable"].includes(error.failure?.code ?? "");

/** The terms of a run whose vocabularies are not read, so every entry shows as unread. */
export const UNREAD = runTerms({});

/** A run's terms: its vocabularies' entries and the engine's fixed words, read for `engineVersion`. */
export const termsOf = (run: Run | undefined, vocabularies?: readonly Vocabulary[]): RunTerms =>
  runTerms({ vocabularies, engineVersion: run?.engine?.version });

/** A cell's values as words, in the run's terms. */
export const cellText = (c: ResultCell, terms: RunTerms) => c.values.map((v) => terms.value(v)).join(", ");
/** The subject a cell's SourceRef names, and the cell a review item covers. */
export const cellSubject = (rowKey: string, field: string) => JSON.stringify([rowKey, field]);
export const itemSubject = (key: string) => `item:${key}`;

export function reviewItemText(item: ReviewItem, rows: readonly ResultRow[]): string {
  if (item.summary) return item.summary;
  const entityOf = new Map(rows.map((row) => [row.key, row.entity]));
  return [...new Set(item.covers.map((c) => runFieldNames(entityOf.get(c.rowKey) ?? "", [c.field])[0]))].join(", ");
}

/** What a paper's evidence is drawn from: its result, the review items over it, and the PDF that opens it, where it has one. */
type EvidenceOf = {
  paperId: string;
  title: string;
  name: string;
  result: Result | null | undefined;
  items?: readonly ReviewItem[];
  pdf?: PdfSource;
  terms: RunTerms;
};

/** The run's text is the engine's rendering of the paper, not its PDF, so each place lands as approximate. The source is keyed by the PDF's digest, or the paper's id without one. */
export function runEvidence({ paperId, title, name, result, items = [], pdf, terms }: EvidenceOf): Evidence {
  const sha256 = pdf?.sha256 || paperId;
  const places: Place[] = (result?.evidence ?? []).map((e) => ({
    id: e.key,
    source: sha256,
    resolution: "approximate",
    ...(e.kind === ResultEvidence_Kind.Quote
      ? {
          anchor: {
            "@context": "http://www.w3.org/ns/anno.jsonld",
            type: "Annotation",
            target: { source: { sha256 }, selector: [{ type: "TextQuoteSelector", exact: e.text }] },
          },
        }
      : { describes: [e.ref, e.at, e.text].filter(Boolean).join(", ") }),
  }));
  const known = new Set(places.map((p) => p.id));
  const evidence: Evidence = {
    sources: [{ sha256, title, cite: name, pdf }],
    places,
    subjects: [],
    links: [],
  };
  const add = (id: string, text: string, label: string | undefined, keys: string[]) => {
    evidence.subjects.push({ id, text, label });
    for (const key of keys) if (known.has(key)) evidence.links.push({ subject: id, place: key });
  };
  for (const row of result?.rows ?? [])
    for (const cell of row.cells)
      add(cellSubject(row.key, cell.field), cellText(cell, terms), cell.field, cellEvidenceKeys(cell));
  for (const item of items)
    add(itemSubject(item.key), reviewItemText(item, result?.rows ?? []), terms.reviewKind(item.kind), item.evidenceKeys);
  return evidence;
}
