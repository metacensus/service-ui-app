// The Data page's reads, from the API's run: each maps the API's records into
// the workspace's snapshot types, and gives a field the API does not carry the
// empty value the components already handle.

import type { QueryClient } from "@tanstack/react-query";
import {
  Value_Kind,
  type Paper,
  type UnsignedClient,
  type Result,
  type ResultEvidence,
  type ResultRow,
  type ResultSummary,
  type Run,
  type Value,
  type Vocabulary,
} from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { resultsQuery, runsQuery } from "@/features/extraction";
import { placeOf } from "@/lib/evidencePlace";
import type { Catalog, PaperIndex, SchemaIndex } from "../model/schemaSelect";
import { isStated, rulesOf, type Passage, type Provenance } from "../model/valueRules";
import type { Manifest, PaperMeta, ProvSource, QuantityValue, Row, RowLevel, RunLabels } from "../types";
import { cellKey, fieldNames, vocabulariesQuery } from "./api-schema";

export type ReviewReader = Pick<UnsignedClient, "listPapers">;

export function manifestOf(run: Run, results: ResultSummary[], papers: Paper[]): Manifest {
  const title = new Map(papers.map((p) => [p.id, p.publication?.title || p.id]));
  const publication = new Map(papers.map((p) => [p.id, p.publicationId]));
  const file = new Map(run.papers.map((p) => [p.paperId, p.publicationFileId]));
  return {
    run_id: run.id,
    domain: "",
    snapshot_format_version: "",
    exported_at: run.recorded ?? "",
    blind: false,
    schema_version: results[0]?.schemaVersion ?? "",
    has_eval: false,
    papers: results.map((r): PaperMeta => {
      const publicationId = publication.get(r.paperId);
      const publicationFileId = file.get(r.paperId);
      const pdf =
        publicationId && publicationFileId
          ? apiClient.getPublicationFile({ publicationId, publicationFileId })
          : "";
      return {
        paper_id: r.paperId,
        document_id: r.paperId,
        title: title.get(r.paperId) ?? r.paperId,
        pdf,
        page_count: 0,
        row_count: r.rows,
        abstained_count: 0,
        field_fill_rate: 0,
        certainty_counts: {},
        tier_counts: {},
        pdf_available: pdf !== "",
        publication_id: publication.get(r.paperId) || undefined,
      };
    }),
    tier_totals: {},
    gate: { blocking_total: 0, by_tier: {} },
    rect_stats: {},
  };
}

/** A catalog's categories by the field and id whose rows fall in them: field → id → the group and key of each. */
type CategoryIndex = Map<string, Map<unknown, { group: string; key: string }[]>>;

const indexes = new WeakMap<Catalog, CategoryIndex>();

function indexOf(catalog: Catalog): CategoryIndex {
  let index = indexes.get(catalog);
  if (!index) {
    index = new Map();
    for (const { name, categories } of catalog)
      for (const { key, fields, id } of categories) {
        const category = { group: name, key };
        for (const field of fields) {
          const byId = index.get(field) ?? new Map();
          index.set(field, byId);
          byId.set(id, [...(byId.get(id) ?? []), category]);
        }
      }
    indexes.set(catalog, index);
  }
  return index;
}

/** The findings of a result that fall in each category of the catalog: group → category key → findings. */
export function categoryCountsOf(catalog: Catalog, result: Result, run?: Run): NonNullable<PaperIndex["categories"]> {
  const index = indexOf(catalog);
  const counts: NonNullable<PaperIndex["categories"]> = Object.fromEntries(
    catalog.map(({ name, categories }) => [name, Object.fromEntries(categories.map((category) => [category.key, 0]))])
  );
  for (const row of rowsOf(result, run)) {
    // A finding counts once in a category, however many of its fields hold the entry.
    const hit = new Set<{ group: string; key: string }>();
    for (const [field, byId] of index)
      for (const value of [row.fields[field]].flat()) for (const category of byId.get(value) ?? []) hit.add(category);
    for (const { group, key } of hit) counts[group][key] += 1;
  }
  return counts;
}

const counted = new WeakMap<Catalog, WeakMap<Result, NonNullable<PaperIndex["categories"]>>>();

function countsOf(catalog: Catalog, result: Result, run?: Run): NonNullable<PaperIndex["categories"]> {
  let byResult = counted.get(catalog);
  if (!byResult) {
    byResult = new WeakMap();
    counted.set(catalog, byResult);
  }
  let counts = byResult.get(result);
  if (!counts) {
    counts = categoryCountsOf(catalog, result, run);
    byResult.set(result, counts);
  }
  return counts;
}

/** The Data table's paper index: every paper of the manifest, its categories not yet counted. */
const schemaIndexOf = (manifest: Manifest): SchemaIndex => ({
  run_id: manifest.run_id,
  papers: manifest.papers.map((p) => ({
    paper_id: p.paper_id,
    row_count: p.row_count,
  })),
});

/**
 * The index with each paper's categories counted over its result. The
 * manifest lists the run's results in order, so the paper at an index is the
 * result at that index; a paper whose result is not read keeps no counts.
 * A result is counted once per catalog.
 */
export const withCategoryCounts = (
  index: SchemaIndex,
  catalog: Catalog,
  results: (Result | undefined)[],
  run?: Run
): SchemaIndex => ({
  ...index,
  papers: index.papers.map((paper, i) => {
    const result = results[i];
    return result ? { ...paper, categories: countsOf(catalog, result, run) } : paper;
  }),
});

/** The labels of a run whose vocabularies are not read: every value shows as stored. */
export const NO_LABELS: RunLabels = { field_labels: {}, id_labels: {}, measure_labels: {}, frame_tags: {} };

/** Each vocabulary's entry labels, under every field of the run's frames that holds it. */
export function labelsOf(run: Run, vocabularies: Vocabulary[]): RunLabels {
  const entries = new Map(
    vocabularies.map((v) => [v.name, Object.fromEntries(v.entries.map((e) => [e.id, e.label]))])
  );
  const id_labels: RunLabels["id_labels"] = {};
  for (const frame of run.frames) {
    const names = fieldNames(frame.entities);
    for (const entity of frame.entities)
      for (const field of entity.fields) {
        const labels = entries.get(field.vocabulary);
        if (labels) id_labels[names.get(cellKey(entity.name, field.name))!] = labels;
      }
  }
  return { field_labels: {}, id_labels, measure_labels: {}, frame_tags: {} };
}

const quantityOf = ({ asPrinted, scale, value, lower, upper }: NonNullable<Value["quantity"]>): QuantityValue => ({
  asPrinted,
  scale,
  value,
  ...(lower && { lower: { asPrinted: lower.asPrinted, value: lower.value } }),
  ...(upper && { upper: { asPrinted: upper.asPrinted, value: upper.value } }),
});

function valueOf(v: Value): unknown {
  switch (v.kind) {
    case Value_Kind.Text:
      return v.text;
    case Value_Kind.Number: {
      const n = Number(v.number);
      return v.number && Number.isFinite(n) ? n : null;
    }
    case Value_Kind.Flag:
      return v.flag;
    case Value_Kind.Term:
      return v.term?.id || v.term?.printed || null;
    case Value_Kind.Quantity:
      return v.quantity ? quantityOf(v.quantity) : null;
    default:
      return null;
  }
}

const sourceOf = (e: ResultEvidence): Passage => ({
  key: e.key,
  kind: e.kind,
  quote: e.text,
  location: placeOf(e),
  page: 0,
});

/**
 * One row per finding: a row without children, its ancestors' cells beneath
 * its own, each field by its name in the schema summary: bare, or qualified by
 * its entity where two entities share it, so a finding and its group each keep
 * their own. A cell with evidence is the paper's; one without is derived. A
 * cell carries the rules its result names, and whether the run's frame says the
 * field is stated, so its rules confirm the value. Without the run's frame, the
 * fields the result's rows hold stand for the entities' fields.
 */
export function rowsOf(result: Result, run?: Run): Row[] {
  const byKey = new Map(result.rows.map((r) => [r.key, r]));
  const parents = new Set(result.rows.map((r) => r.parentKey).filter(Boolean));
  const evidence = new Map(result.evidence.map((e) => [e.key, e]));
  const lineage = (key: string) => {
    const chain: ResultRow[] = [];
    // Stops at a row already seen, so a malformed cycle ends.
    for (let row = byKey.get(key); row && !chain.includes(row); row = byKey.get(row.parentKey)) chain.unshift(row);
    return chain;
  };
  const frame = run?.frames.find((f) => f.version === result.schemaVersion);
  const entities: { name: string; key: string[]; fields: { name: string }[] }[] = frame?.entities ?? entitiesOf(result);
  const names = fieldNames(entities);
  const nameOf = (entity: string, field: string) => names.get(cellKey(entity, field)) ?? field;
  const levelOf = (row: ResultRow): RowLevel => {
    const entity = entities.find((e) => e.name === row.entity);
    return {
      entity: row.entity,
      key: row.key,
      keyFields: (entity?.key ?? []).map((field) => nameOf(row.entity, field)),
      fields: (entity?.fields ?? []).map((field) => nameOf(row.entity, field.name)),
    };
  };
  return result.rows
    .filter((r) => !parents.has(r.key))
    .map((leaf, row_index) => {
      const fields: Row["fields"] = {};
      const provenance: Record<string, Provenance> = {};
      const chain = lineage(leaf.key);
      for (const row of chain)
        for (const cell of row.cells) {
          const name = nameOf(row.entity, cell.field);
          const values = cell.values.map(valueOf);
          fields[name] = values.length === 1 ? values[0] : values;
          const passageOf = (k: string) => {
            const e = evidence.get(k);
            return e ? sourceOf(e) : undefined;
          };
          const sources = cell.evidenceKeys.flatMap((k) => passageOf(k) ?? []);
          const missing = cell.values.find((v) => v.kind === Value_Kind.Missing)?.missing;
          provenance[name] = {
            type: cell.evidenceKeys.length > 0 ? "paper" : "derived",
            sources,
            rules: rulesOf(cell, passageOf),
            stated: isStated(run, result.schemaVersion, row.entity, cell.field),
            ...(missing && { missing_reason: missing.replaceAll("_", " ") }),
          };
        }
      return { row_index, identity: { document_id: result.paperId }, fields, provenance, lineage: chain.map(levelOf) };
    });
}

/** The entities and fields a result's rows hold, in the order they appear, where the run's frame is not at hand. */
function entitiesOf(result: Result) {
  const entities = new Map<string, { name: string; key: string[]; fields: { name: string }[] }>();
  for (const row of result.rows) {
    const entity = entities.get(row.entity) ?? { name: row.entity, key: [], fields: [] };
    entities.set(row.entity, entity);
    for (const { field } of row.cells) if (!entity.fields.some((f) => f.name === field)) entity.fields.push({ name: field });
  }
  return [...entities.values()];
}

async function readManifest(queryClient: QueryClient, reader: ReviewReader, topicId: string, run: Run): Promise<Manifest> {
  const [results, papers] = await Promise.all([
    queryClient.ensureQueryData(resultsQuery(topicId, run.id)),
    reader.listPapers({ topicId }),
  ]);
  return manifestOf(run, results, papers);
}

async function readRun(queryClient: QueryClient, topicId: string, runId: string): Promise<Run> {
  const run = (await queryClient.ensureQueryData(runsQuery(topicId))).find((r) => r.id === runId);
  if (!run) throw new Error(`No run ${runId} in topic ${topicId}`);
  return run;
}

export async function fetchManifest(
  queryClient: QueryClient,
  topicId: string,
  runId: string,
  reader: ReviewReader = apiClient.unsigned
): Promise<Manifest> {
  return readManifest(queryClient, reader, topicId, await readRun(queryClient, topicId, runId));
}

export async function fetchSchemaIndex(
  queryClient: QueryClient,
  topicId: string,
  runId: string,
  reader: ReviewReader = apiClient.unsigned
): Promise<SchemaIndex> {
  return schemaIndexOf(await fetchManifest(queryClient, topicId, runId, reader));
}

export async function fetchRunLabels(queryClient: QueryClient, topicId: string, runId: string): Promise<RunLabels> {
  const [run, vocabularies] = await Promise.all([
    readRun(queryClient, topicId, runId),
    queryClient.ensureQueryData(vocabulariesQuery(topicId, runId)),
  ]);
  return labelsOf(run, vocabularies);
}
