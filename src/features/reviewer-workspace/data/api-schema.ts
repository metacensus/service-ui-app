import { useMemo } from "react";
import { resultFrame, runEntities } from "@metacensus/library-ui";
import {
  queryOptions,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  Value_Kind,
  type Result,
  type ResultSummary,
  type RunFrame,
  type Run,
  type Value,
  type Vocabulary,
} from "@metacensus/library-api";

import { apiClient } from "@/lib/apiClient";
import { resultQuery, resultsQuery, retryUnlessRefused, runsQuery } from "@/features/extraction";
import { humanizeSchemaFieldName } from "@/features/reviewer-workspace/model/schemaView";
import type {
  NumericStats,
  SchemaField,
  SchemaGroup,
  SchemaSummary,
  TopValue,
} from "@/features/reviewer-workspace/types";
import { cellKey, fieldNames } from "@/features/reviewer-workspace/model/fieldNames";

/** How many of a field's most frequent values the summary keeps. */
export const TOP_N = 10;

/** How many results are read at once: each is large and slow to serve. */
export const RESULT_READS = 6;

/** A run's vocabularies are stored once, so every reader of them shares one read per visit. */
export const vocabulariesQuery = (topicId: string, runId: string) =>
  queryOptions({
    queryKey: ["run-vocabularies", topicId, runId],
    queryFn: () => apiClient.unsigned.listVocabularies({ topicId, runId }),
    retry: retryUnlessRefused,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });

/** A label's key, and the key its reported forms are held under. */
const labelKey = (vocabulary: string, id: string) => `${vocabulary}:${id}`;

/** One printed spelling of a label, with the cells that carry it and the papers they are in. */
export type ReportedForm = {
  /** The label as the paper printed it; empty where the result records none. */
  printed: string;
  cells: number;
  paperIds: string[];
};

/** One schema a run adopted, read over the results that name it. */
export type FrameRead = {
  /** The schema's digest, which identifies it; the version is a label that means something only inside the run. */
  sha256: string;
  version: string;
  summary: SchemaSummary;
  groups: SchemaGroup[];
  /** Each label's reported forms over the results read so far, by `labelKey`. */
  forms: Map<string, ReportedForm[]>;
  /** The id a term resolves to: the end of its `replacedBy` chain; an id with no replacement is its own. */
  currentId: (vocabulary: string, id: string) => string;
  /** The papers whose results name the schema, sorted. */
  paperIds: string[];
  /** The schema's entities as the contract gives them, each field with its `printedField`, `vocabulary` and `missingReasons`. */
  entities: RunFrame["entities"];
  /** The results read so far that name the schema, each with its paper's id and its rows. */
  results: Result[];
};

/** What a run's results hold that no schema of the run accounts for. */
export type Stray = {
  /** Results naming a version the run holds no frame for. */
  results: number;
  /** Rows, among the results read, of an entity their own schema does not declare. */
  rows: number;
};

export type ApiSchemaSummary = {
  /** Set once the run is read: each schema the run adopted, in the order adopted, its counts over the results read so far. */
  frames: FrameRead[] | undefined;
  stray: Stray;
  /** Set with `frames`: the latest schema's summary. */
  summary: SchemaSummary | undefined;
  /** Whether the run's vocabularies could not be read, so no label is listed. */
  vocabulariesFailed: boolean;
  read: number;
  failed: number;
  total: number | undefined;
  isLoading: boolean;
  isError: boolean;
};

const NONE: Vocabulary[] = [];
const NO_STRAY: Stray = { results: 0, rows: 0 };

export function useRun(topicId: string, runId: string | null) {
  return useQuery({ ...runsQuery(topicId), enabled: runId !== null, select: (runs) => runs.find((r) => r.id === runId) }).data;
}

/**
 * The run's groups, read from its list and vocabularies, which every reader of
 * the run shares. A failed vocabulary read leaves the groups, with no label,
 * and sets `vocabulariesFailed`.
 */
export function useSchemaGroups(topicId: string, runId: string | null) {
  const enabled = runId !== null;
  const runs = useQuery({ ...runsQuery(topicId), enabled });
  const vocabularies = useQuery({ ...vocabulariesQuery(topicId, runId ?? ""), enabled });
  const run = runs.data?.find((r) => r.id === runId);
  const served = vocabularies.data ?? (vocabularies.isError ? NONE : undefined);
  const groups = useMemo(() => run && served && schemaGroupsOf(run, served), [run, served]);
  return {
    run,
    vocabularies: served,
    groups,
    vocabulariesFailed: vocabularies.isError && !vocabularies.data,
    isLoading: runs.isLoading || vocabularies.isLoading,
    isError: (runs.isError && !runs.data) || (runs.isSuccess && run === undefined),
  };
}

/**
 * The run's schemas, read from the API: each frame's fields as soon as the run
 * and its vocabularies are read, and their fill and values counted over each
 * result as it arrives, at most `RESULT_READS` read at once.
 */
export function useApiSchemaSummary(topicId: string, runId: string | null): ApiSchemaSummary {
  const queryClient = useQueryClient();
  const id = runId ?? "";
  const { run, vocabularies, vocabulariesFailed, ...read } = useSchemaGroups(topicId, runId);
  const summaries = useQuery({ ...resultsQuery(topicId, id), enabled: runId !== null });

  const reads = (summaries.data ?? []).map((summary) => resultQuery(topicId, id, summary.id));
  const open = openReads(
    reads.map((options) => {
      const status = queryClient.getQueryState(options.queryKey)?.status;
      return status === "success" || status === "error";
    })
  );
  const { loaded, failed } = useQueries({
    queries: reads.map((options, i) => ({ ...options, enabled: open[i] })),
    combine: settledResults,
  });

  const adopted = useMemo(
    () => run && vocabularies && schemaFramesOf(run, summaries.data ?? [], loaded, vocabularies, vocabulariesFailed),
    [run, summaries.data, loaded, vocabularies, vocabulariesFailed]
  );
  const latest = adopted?.frames.at(-1);
  return {
    frames: adopted?.frames,
    stray: adopted?.stray ?? NO_STRAY,
    summary: latest?.summary,
    vocabulariesFailed,
    read: loaded.length,
    failed,
    total: summaries.data?.length,
    isLoading: read.isLoading,
    isError: read.isError || (summaries.isError && !summaries.data),
  };
}

/**
 * Every result of the run, each in the position of its summary and undefined
 * until read or where its read failed, at most `RESULT_READS` read at once,
 * through the queries the Schema page shares.
 */
export function useRunResults(topicId: string, runId: string | null, enabled: boolean) {
  const queryClient = useQueryClient();
  const id = runId ?? "";
  const on = enabled && runId !== null;
  const summaries = useQuery({ ...resultsQuery(topicId, id), enabled: on });
  const reads = (summaries.data ?? []).map((summary) => resultQuery(topicId, id, summary.id));
  const open = openReads(
    reads.map((options) => {
      const status = queryClient.getQueryState(options.queryKey)?.status;
      return status === "success" || status === "error";
    })
  );
  return useQueries({
    queries: reads.map((options, i) => ({ ...options, enabled: on && open[i] })),
    combine: resultsInOrder,
  });
}

const resultsInOrder = (queries: UseQueryResult<Result>[]) => ({
  results: queries.map((query) => query.data),
  failed: queries.some((query) => query.isError && !query.data),
});

// Module-level, so useQueries keeps its combined value between renders.
const settledResults = (queries: UseQueryResult<Result>[]) => ({
  loaded: queries.flatMap((query) => (query.data ? [query.data] : [])),
  failed: queries.filter((query) => query.isError && !query.data).length,
});

/** Which reads may run: every settled one, and the first `RESULT_READS` of the rest. */
export function openReads(settled: boolean[]): boolean[] {
  let unsettled = 0;
  return settled.map((done) => done || unsettled++ < RESULT_READS);
}

/**
 * The groups of the run's entities across every frame it adopted: each entity, titled, after its parent
 * and at its depth, siblings in the merged entities' order (an entity a later frame re-names moves last), an entity in a parent cycle
 * a root, with its fields by their summary names and the entries of each
 * vocabulary they hold, once per vocabulary, each with the fields of the
 * entity that hold it.
 */
export function schemaGroupsOf(run: Run, vocabularies: Vocabulary[]): SchemaGroup[] {
  return groupsOf(runEntities(run), vocabularies);
}

function groupsOf(entities: RunFrame["entities"], vocabularies: Vocabulary[]): SchemaGroup[] {
  const names = fieldNames(entities);
  const present = new Set(entities.map((entity) => entity.name));
  const served = new Map(vocabularies.map((vocabulary) => [vocabulary.name, vocabulary]));
  const visited = new Set<string>();
  const groupOf = (entity: RunFrame["entities"][number], depth: number): SchemaGroup[] => {
    visited.add(entity.name);
    const held = [...new Set(entity.fields.map((field) => field.vocabulary).filter(Boolean))];
    return [
      {
        name: entity.name,
        title: humanizeSchemaFieldName(entity.name),
        depth,
        fields: entity.fields.map((field) => names.get(cellKey(entity.name, field.name))!),
        vocabularies: held,
        labels: held.flatMap((name) =>
          (served.get(name)?.entries ?? []).map((entry) => ({
            vocabulary: name,
            id: entry.id,
            label: entry.label,
            aliases: entry.aliases,
            fields: entity.fields.filter((field) => field.vocabulary === name).map((field) => field.name),
          }))
        ),
      },
      ...entities
        .filter((child) => child.parent === entity.name && !visited.has(child.name))
        .flatMap((child) => groupOf(child, depth + 1)),
    ];
  };
  const roots = entities.filter((entity) => !present.has(entity.parent));
  // An entity in a parent cycle is reached from no root, so it becomes one.
  return [...roots, ...entities].flatMap((entity) => (visited.has(entity.name) ? [] : groupOf(entity, 0)));
}

/** The id a term resolves to: the end of its `replacedBy` chain, which stops at a cycle; an id with no replacement is its own. */
function currentIdOf(vocabularies: Vocabulary[]): (vocabulary: string, id: string) => string {
  const replaced = new Map(
    vocabularies.flatMap((vocabulary) =>
      vocabulary.retired
        .filter((retired) => retired.replacedBy)
        .map((retired) => [labelKey(vocabulary.name, retired.oldId), retired.replacedBy] as const)
    )
  );
  return (vocabulary, id) => {
    const seen = new Set([id]);
    for (let next = replaced.get(labelKey(vocabulary, id)); next && !seen.has(next); next = replaced.get(labelKey(vocabulary, id))) {
      seen.add(next);
      id = next;
    }
    return id;
  };
}

/**
 * Each label's reported forms, by `labelKey`: the distinct `printed` spellings
 * of the Term values that name it, most cells first, then by spelling, and a
 * value with no printed label last, as one form with an empty `printed`.
 * A retired id folds onto the entry its `replacedBy` chain ends at; one with
 * no replacement keeps its own key, which names no entry, so it is listed under
 * no label. A pending request, which has no id, and a missing value name no
 * label.
 */
export function reportedFormsOf(
  results: Result[],
  vocabularies: Vocabulary[]
): Map<string, ReportedForm[]> {
  const current = currentIdOf(vocabularies);
  const tallies = new Map<string, Map<string, { cells: number; papers: Set<string> }>>();
  for (const result of results)
    for (const row of result.rows)
      for (const cell of row.cells)
        for (const value of cell.values) {
          const term = value.kind === Value_Kind.Term ? value.term : undefined;
          if (!term?.id) continue;
          const key = labelKey(term.vocabulary, current(term.vocabulary, term.id));
          const forms = tallies.get(key) ?? new Map();
          const form = forms.get(term.printed) ?? { cells: 0, papers: new Set<string>() };
          form.cells += 1;
          form.papers.add(result.paperId);
          forms.set(term.printed, form);
          tallies.set(key, forms);
        }
  return new Map(
    [...tallies].map(([key, forms]) => [
      key,
      [...forms]
        .map(([printed, { cells, papers }]) => ({ printed, cells, paperIds: [...papers].sort() }))
        .sort(
          (a, b) =>
            Number(a.printed === "") - Number(b.printed === "") ||
            b.cells - a.cells ||
            a.printed.localeCompare(b.printed)
        ),
    ])
  );
}

type Tally = {
  rows: number;
  filled: number;
  papers: Set<string>;
  counts: Map<string, number>;
  numbers: number[];
};

/**
 * Every schema the run adopted, in the order adopted, each counted over the
 * results that name its version: its fields, its groups and its labels' forms.
 */
export function schemaFramesOf(
  run: Run,
  summaries: ResultSummary[],
  results: Result[],
  vocabularies: Vocabulary[],
  vocabulariesFailed = false
): { frames: FrameRead[]; stray: Stray } {
  const versions = new Set(run.frames.map((frame) => frame.version));
  const strayRows = results.reduce((sum, result) => {
    const frame = resultFrame(run, result);
    const declared = new Set(frame?.entities.map((entity) => entity.name));
    return frame ? sum + result.rows.filter((row) => !declared.has(row.entity)).length : sum;
  }, 0);
  return {
    frames: run.frames.map((frame) => {
      const named = results.filter((result) => result.schemaVersion === frame.version);
      return {
        sha256: frame.sha256,
        version: frame.version,
        summary: frameSummaryOf(frame, named, vocabularies, vocabulariesFailed),
        groups: groupsOf(frame.entities, vocabularies),
        forms: reportedFormsOf(named, vocabularies),
        currentId: currentIdOf(vocabularies),
        entities: frame.entities,
        results: named,
        paperIds: [...new Set(summaries.filter((summary) => summary.schemaVersion === frame.version).map((summary) => summary.paperId))].sort(),
      };
    }),
    stray: { results: summaries.filter((summary) => !versions.has(summary.schemaVersion)).length, rows: strayRows },
  };
}

export function frameSummaryOf(
  frame: RunFrame,
  results: Result[],
  vocabularies: Vocabulary[],
  vocabulariesFailed = false
): SchemaSummary {
  const entities = frame.entities;
  const names = fieldNames(entities);
  const labels = termLabels(vocabularies);
  const current = currentIdOf(vocabularies);
  const tallies = new Map<string, Tally>(
    [...names.keys()].map((key) => [
      key,
      { rows: 0, filled: 0, papers: new Set(), counts: new Map(), numbers: [] },
    ])
  );
  const fieldsOf = new Map(entities.map((entity) => [entity.name, entity.fields]));

  for (const result of results) {
    for (const row of result.rows) {
      const cells = new Map(row.cells.map((cell) => [cell.field, cell.values]));
      for (const field of fieldsOf.get(row.entity) ?? []) {
        const tally = tallies.get(cellKey(row.entity, field.name))!;
        tally.rows += 1;
        const present = (cells.get(field.name) ?? []).filter(
          (value) => value.kind !== Value_Kind.Missing
        );
        if (present.length === 0) continue;
        tally.filled += 1;
        tally.papers.add(result.paperId);
        for (const value of present) {
          const shown = display(value, labels, current, vocabulariesFailed);
          tally.counts.set(shown, (tally.counts.get(shown) ?? 0) + 1);
          const number = numberOf(value);
          if (number !== undefined) tally.numbers.push(number);
        }
      }
    }
  }

  const fields: SchemaField[] = entities.flatMap((entity) =>
    entity.fields.map((field) => {
      const key = cellKey(entity.name, field.name);
      const tally = tallies.get(key)!;
      return {
        name: names.get(key)!,
        type: field.type || null,
        required: field.required,
        identity_dimension: entity.key.includes(field.name),
        description: field.description || null,
        non_null_count: tally.filled,
        total_count: tally.rows,
        fill_rate: tally.rows === 0 ? 0 : tally.filled / tally.rows,
        papers_populating: tally.papers.size,
        distinct_values: tally.counts.size,
        numeric: numericOf(tally.numbers),
        top_values: topValues(tally.counts),
      };
    })
  );

  return {
    field_count: fields.length,
    top_n: TOP_N,
    fields,
  };
}

const termLabels = (vocabularies: Vocabulary[]): Map<string, string> =>
  new Map(
    vocabularies.flatMap((vocabulary) =>
      vocabulary.entries.map((entry) => [cellKey(vocabulary.name, entry.id), entry.label] as const)
    )
  );

/** A value as a reviewer reads it: a term by its entry's label, a retired id by its replacement's, or by its id when the vocabularies could not be read. */
export function display(
  value: Value,
  labels: Map<string, string>,
  current: (vocabulary: string, id: string) => string,
  vocabulariesFailed: boolean
): string {
  switch (value.kind) {
    case Value_Kind.Number:
      return value.number;
    case Value_Kind.Flag:
      return String(value.flag);
    case Value_Kind.Term: {
      const term = value.term;
      if (!term) return "";
      if (vocabulariesFailed) return term.id || term.printed;
      return labels.get(cellKey(term.vocabulary, current(term.vocabulary, term.id))) || term.printed || term.id;
    }
    case Value_Kind.Quantity:
      return value.quantity?.asPrinted ?? "";
    default:
      return value.text;
  }
}

function numberOf(value: Value): number | undefined {
  const decimal =
    value.kind === Value_Kind.Number
      ? value.number
      : value.kind === Value_Kind.Quantity
        ? value.quantity?.value
        : undefined;
  if (!decimal) return undefined;
  const number = Number(decimal);
  return Number.isFinite(number) ? number : undefined;
}

const numericOf = (numbers: number[]): NumericStats | undefined =>
  numbers.length === 0
    ? undefined
    : {
        min: numbers.reduce((a, b) => Math.min(a, b)),
        max: numbers.reduce((a, b) => Math.max(a, b)),
        count_non_null: numbers.length,
      };

const topValues = (counts: Map<string, number>): TopValue[] =>
  [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, TOP_N)
    .map(([value, count]) => ({ value, count }));
