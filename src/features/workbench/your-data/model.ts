import { counted } from "@metacensus/library-ui";
import {
  AnalysisFilter_Operator,
  AnalysisSpec_Part,
  Value_Kind,
  type AnalysisFilter,
  type AnalysisComparability,
  type AnalysisCounts,
  type AnalysisSelection,
  type Result,
  type ResultSummary,
  type Run,
  type Value,
  type Vocabulary,
} from "@metacensus/library-api";
import { printed } from "../studies/model";
import { countFieldsOf, defaultCounts } from "../spec/counts";

/** A field of the run's schema, as its frame names it. */
export type Field = {
  name: string;
  /** The engine's type: "integer" and "quantity" fields can hold counts. */
  type: string;
  /** The frame's entity that holds it. */
  entity: string;
  description: string;
  required: boolean;
  /** Filled by a rule from another field, not read from the paper. */
  derived: boolean;
  /** The `Vocabulary.name` whose entries are its values; empty for none. */
  vocabulary: string;
  /** The field of its entity that holds the paper's own wording of it; empty for none. */
  printedField?: string;
};

/** One row of one paper's result, reduced to the entry ids each field holds. */
export type Row = {
  paperId: string;
  entity: string;
  key: string;
  parentKey: string;
  cells: Record<string, string[]>;
  /** Each field's values as the paper printed them. */
  printed?: Record<string, string[]>;
};

/** What the run routes hold of a run at one schema version. */
export type RunData = {
  /** Each entity's parent, as the frame names it: empty for a top-level entity. */
  parents: Record<string, string>;
  fields: Field[];
  /** The fields that can hold a count: the integers and quantities. */
  countFields: string[];
  /** The counts a selection starts with. */
  defaultCounts: AnalysisCounts | undefined;
  rows: Row[];
  /** Each vocabulary's entries, in order: `Vocabulary.name` to `[id, label]`. */
  vocabularies: Record<string, [string, string][]>;
  /** Each vocabulary's retired ids: `Vocabulary.name` to each id taken out and the entry that replaces it, empty for none. */
  retired: Record<string, Record<string, string>>;
};

export type FieldValue = { id: string; label: string; rows: number; papers: number };

/** The rows that hold an id the field's vocabulary does not list, and those ids: retired from it, or never in it. */
export type Unlisted = { rows: number; retired: string[]; never: string[] };

export type FieldStats = {
  /** The share of the entity's rows that hold a value for the field; undefined with no rows. */
  fill: number | undefined;
  /** The vocabulary's current entries, the only values a filter may hold. */
  values: FieldValue[];
  unlisted: Unlisted;
};

/** What a reading keeps: its rows of the candidates, and its papers, listed, of the candidates' papers. */
export type Counts = { rows: number; ofRows: number; papers: string[]; ofPapers: number };

/** What the reads give a run's data: its vocabularies and results. */
export type RunReads = {
  listVocabularies: (req: { topicId: string; runId: string }) => Promise<Vocabulary[]>;
  getResult: (req: { topicId: string; runId: string; resultId: string }) => Promise<Result>;
  listResults: (req: { topicId: string; runId: string }) => Promise<ResultSummary[]>;
};

/** The most results read at once. */
export const READS_AT_ONCE = 6;

/** A value's id: the vocabulary entry a term names. A pending term, which names
 *  none, and a value of a field with no vocabulary have no id, since a filter's
 *  values are entry ids. */
const idOf = (value: Value): string | undefined => (value.kind === Value_Kind.Term ? value.term?.id || undefined : undefined);

export const dataOf = (run: Run, schemaVersion: string, vocabularies: Vocabulary[], results: Result[]): RunData => {
  const entities = run.frames.find((frame) => frame.version === schemaVersion)?.entities ?? [];
  return {
    parents: Object.fromEntries(entities.map((entity) => [entity.name, entity.parent])),
    fields: entities.flatMap((entity) =>
      entity.fields.map((field) => ({
        name: field.name,
        type: field.type,
        entity: entity.name,
        description: field.description,
        required: field.required,
        derived: field.mode === "computed" || field.computed !== undefined,
        vocabulary: field.vocabulary,
        printedField: field.printedField,
      })),
    ),
    countFields: countFieldsOf(entities),
    defaultCounts: defaultCounts(entities),
    rows: results
      .filter((result) => result.schemaVersion === schemaVersion)
      .flatMap((result) =>
        result.rows.map((row) => ({
          paperId: result.paperId,
          entity: row.entity,
          key: row.key,
          parentKey: row.parentKey,
          cells: Object.fromEntries(
            row.cells.map((cell) => [cell.field, cell.values.map(idOf).filter((id): id is string => id !== undefined)]),
          ),
          printed: Object.fromEntries(
            row.cells.map((cell) => [cell.field, cell.values.filter((value) => value.kind !== Value_Kind.Missing).map(printed).filter(Boolean)]),
          ),
        })),
      ),
    vocabularies: Object.fromEntries(
      vocabularies.map((v) => [v.name, v.entries.map((entry): [string, string] => [entry.id, entry.label])]),
    ),
    retired: Object.fromEntries(vocabularies.map((v) => [v.name, Object.fromEntries(v.retired.map((r) => [r.oldId, r.replacedBy]))])),
  };
};

/** Runs `task` over each item, at most `limit` at once, keeping the items' order. */
export async function mapLimit<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await task(items[i]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Reads a run's vocabularies and the results of one schema version, a few at a time. */
export async function readRunResults(
  api: RunReads,
  topicId: string,
  runId: string,
  schemaVersion: string,
): Promise<{ vocabularies: Vocabulary[]; results: Result[] }> {
  const [vocabularies, summaries] = await Promise.all([
    api.listVocabularies({ topicId, runId }),
    api.listResults({ topicId, runId }),
  ]);
  const results = await mapLimit(
    summaries.filter((summary) => summary.schemaVersion === schemaVersion),
    READS_AT_ONCE,
    ({ id }) => api.getResult({ topicId, runId, resultId: id }),
  );
  return { vocabularies, results };
}

export const fieldOf = (data: RunData, name: string): Field | undefined => data.fields.find((field) => field.name === name);

export const labelOf = (data: RunData | undefined, field: Field | undefined, id: string): string =>
  data?.vocabularies[field?.vocabulary ?? ""]?.find(([entry]) => entry === id)?.[1] ?? id;

/** The entry ids a row holds for a field. A derived field holds none while the
 *  selection keeps only what the papers report. */
export const idsOf = (row: Row, field: Field | undefined, includeDerived: boolean): string[] =>
  !field || (!includeDerived && field.derived) ? [] : (row.cells[field.name] ?? []);

/** A field's fill, its vocabulary's entries with the rows and papers that hold
 *  each, and the rows holding any other id, counted from the run's results. */
export function statsOf(data: RunData, field: Field, includeDerived = true): FieldStats {
  const rows = data.rows.filter((row) => row.entity === field.entity);
  const listed = data.vocabularies[field.vocabulary] ?? [];
  const known = new Set(listed.map(([id]) => id));
  const retired = data.retired[field.vocabulary] ?? {};
  const held = new Map<string, { rows: number; papers: Set<string> }>();
  const unlisted = { rows: 0, retired: new Set<string>(), never: new Set<string>() };
  let filled = 0;
  for (const row of rows) {
    const ids = new Set(idsOf(row, field, includeDerived));
    if (ids.size > 0) filled++;
    const others = [...ids].filter((id) => !known.has(id));
    if (others.length > 0) unlisted.rows++;
    for (const id of others) unlisted[Object.hasOwn(retired, id) ? "retired" : "never"].add(id);
    for (const id of ids) {
      const entry = held.get(id) ?? { rows: 0, papers: new Set<string>() };
      entry.rows++;
      entry.papers.add(row.paperId);
      held.set(id, entry);
    }
  }
  const value = (id: string, label: string): FieldValue => ({
    id,
    label,
    rows: held.get(id)?.rows ?? 0,
    papers: held.get(id)?.papers.size ?? 0,
  });
  return {
    fill: rows.length > 0 ? filled / rows.length : undefined,
    values: listed.map(([id, label]) => value(id, label)),
    unlisted: { rows: unlisted.rows, retired: [...unlisted.retired], never: [...unlisted.never] },
  };
}

/** A value of a filter the API refuses, and the current entry that replaces it, if any. */
export type Refused = { id: string; reason: "retired" | "never"; replacement?: { id: string; label: string } };

/** The values of a filter the API refuses: those no current entry holds of the vocabulary of any field of its name.
 *  A field with no vocabulary has its values unchecked. */
export function refusedOf(data: RunData | undefined, filter: AnalysisFilter): Refused[] {
  if (!data) return [];
  const names = [...new Set(data.fields.filter((f) => f.name === filter.field && f.vocabulary !== "").map((f) => f.vocabulary))];
  const labelIn = (id: string) => names.map((name) => data.vocabularies[name]?.find(([entry]) => entry === id)?.[1]).find((label) => label !== undefined);
  return filter.values.flatMap((id): Refused[] => {
    if (names.length === 0 || labelIn(id) !== undefined) return [];
    const to = names.map((name) => data.retired[name] ?? {}).find((retired) => Object.hasOwn(retired, id))?.[id];
    if (to === undefined) return [{ id, reason: "never" }];
    const label = labelIn(to);
    return [{ id, reason: "retired", ...(label !== undefined && { replacement: { id: to, label } }) }];
  });
}

/** The filter's values with `id` ticked when `on` and not otherwise, and each value the API refuses dropped: ticking a current value replaces a refused one. */
export const tickedOffered = (data: RunData | undefined, filter: AnalysisFilter, id: string, on: boolean): string[] => {
  const refused = new Set(refusedOf(data, filter).map((r) => r.id));
  const kept = filter.values.filter((value) => !refused.has(value) && (on || value !== id));
  return on && !kept.includes(id) ? [...kept, id] : kept;
};

const quoted = (text: string) => `“${text}”`;

const listedText = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** Why a field's rows hold values its list does not offer. */
export const unlistedText = ({ rows, retired, never }: Unlisted): string => {
  const one = retired.length + never.length === 1;
  const why =
    retired.length > 0 && never.length > 0
      ? "some were retired from the list, and some were never in it"
      : `${one ? "it was" : "they were"} ${retired.length > 0 ? "retired from the list" : "never in the list"}`;
  return `${counted(rows, "row holds", "rows hold")} ${one ? "a value" : "values"} that can't be picked: ${why}.`;
};

const REASONS: Record<Refused["reason"], string> = { retired: "was retired from the list", never: "was never in the list" };

/** What a member reads of a value a saved filter holds that the API refuses. */
export const refusedText = ({ id, reason, replacement }: Refused): string =>
  `${quoted(id)} ${REASONS[reason]}${replacement ? `, and ${quoted(replacement.label)} replaces it` : ""}. Tick a value to replace it: no change to this analysis saves while it holds ${quoted(id)}.`;

/** What a member reads of the clauses and filters, each by its label, that hold values the API refuses. */
export const refusedAlert = (held: { label: string; refused: Refused[] }[]): string =>
  cap(
    `${listedText(held.map(({ label, refused }) => `${label} holds ${listedText(refused.map((r) => quoted(r.id)))}`))}, which ${
      held.length === 1 ? "its list doesn't" : "their lists don't"
    } offer. No change to this analysis saves until ${held.flatMap((h) => h.refused).length === 1 ? "it is" : "each is"} replaced: open it and tick another value.`,
  );

/** The selection's clauses and filters, in the order the canvas shows them. */
export const filtersOf = (selection: AnalysisSelection | undefined): AnalysisFilter[] =>
  selection
    ? [selection.outcome, selection.exposure, selection.comparator, ...selection.filters].filter(
        (filter): filter is AnalysisFilter => filter !== undefined,
      )
    : [];

/** The values a selection reads: reported ones, or those and the ones a rule derived. */
export const VALUES = { reported: "Reported", derived: "Reported and derived" } as const;

const depth = (data: RunData, entity: string): number => (data.parents[entity] ? 1 + depth(data, data.parents[entity]!) : 0);

/** How a selection's two counts read for a reader: "events" or "total". */
export type CountRole = "events" | "total";

/** A count field a rule computes, which a selection keeping reported values cannot read. */
export type ComputedCount = { role: CountRole; field: string };

/** The selection's count fields that a rule computes, when it keeps reported values only. */
export const computedCounts = (data: RunData, counts: AnalysisCounts | undefined, includeDerived: boolean): ComputedCount[] =>
  includeDerived || !counts
    ? []
    : (["events", "total"] as const).flatMap((role) => (fieldOf(data, counts[role])?.derived ? [{ role, field: counts[role] }] : []));

/** What a member reads for a study, or every study, a computed count leaves out. */
export const computedReason = (computed: ComputedCount[]): string => {
  const named = computed.map(({ role, field }) => `the ${role} count (${field})`);
  return `${named.join(" and ")} ${named.length === 1 ? "is" : "are"} computed by a rule, and Values is set to "${VALUES.reported}".`;
};

/** What a member can change to read the studies a computed count leaves out. */
export const computedChange = `Under Your data, set Values to "${VALUES.derived}" or choose other Counts.`;

/** The filters every candidate row keeps, and under `counts` the arms of which it keeps one. */
export type Reading = { filters: AnalysisFilter[]; arms: AnalysisFilter[] };

/** How a selection reads its rows. Without `counts`, every clause and filter
 *  must keep a row. Under `counts`, the outcome and every filter must, and the
 *  exposure or the comparator: the arms may share a field. */
export const readingOf = (selection: AnalysisSelection | undefined): Reading =>
  selection?.counts
    ? {
        filters: [selection.outcome, ...selection.filters].filter((filter): filter is AnalysisFilter => filter !== undefined),
        arms: [selection.exposure, selection.comparator].filter((filter): filter is AnalysisFilter => filter !== undefined),
      }
    : { filters: filtersOf(selection), arms: [] };

/** The ancestors of a row, itself first. */
export const chainOf = (byKey: Map<string, Row>, row: Row): Row[] => {
  const chain: Row[] = [];
  for (let at: Row | undefined = row; at; at = byKey.get(at.parentKey)) chain.push(at);
  return chain;
};

/** Which of the `computed` count fields a row holds: its entity or an ancestor's holds the field, or a row of the
 *  field's entity sits beneath it. */
const holdsOf = (data: RunData, byKey: Map<string, Row>, computed: ComputedCount[]) => {
  const entities = new Map(computed.map(({ field }) => [field, fieldOf(data, field)!.entity]));
  const above = new Map(computed.map(({ field }) => [field, new Set<string>()]));
  for (const row of data.rows)
    for (const [field, entity] of entities)
      if (row.entity === entity) for (const at of chainOf(byKey, row)) above.get(field)!.add(at.key);
  return (row: Row): ComputedCount[] => computed.filter(({ field }) => above.get(field)!.has(row.key) || chainOf(byKey, row).some((at) => at.entity === entities.get(field)));
};

/** The rows of the deepest entity that holds a filtered field (of all rows
 *  when nothing is filtered), the ones every filter keeps, and the ones that
 *  also keep clear of a computed count. A row passes a filter on its own
 *  entity by its own cells, and a filter on an ancestor entity through the
 *  row's parent chain. A filter on an entity that is neither is not applied:
 *  the counts are the results' view, and the contract's own count before a save
 *  is a gap. Under `counts` with reported values only, a row is also not kept
 *  when its entity, an ancestor's or a descendant's holds a count field a rule
 *  computes, since the analysis refuses its count. */
function read(data: RunData, { filters, arms }: Reading, includeDerived: boolean, counts: AnalysisCounts | undefined) {
  const armed = counts ? arms : [];
  const placed = [...filters, ...armed].flatMap((filter) => {
    const field = fieldOf(data, filter.field);
    return field ? [{ filter, entity: field.entity }] : [];
  });
  const target = placed.map((p) => p.entity).sort((a, b) => depth(data, b) - depth(data, a))[0];
  const rows = target === undefined ? data.rows : data.rows.filter((row) => row.entity === target);
  const byKey = new Map(data.rows.map((row) => [row.key, row]));
  const ancestorIn = (row: Row, entity: string): Row | undefined => chainOf(byKey, row).find((at) => at.entity === entity);
  const keeps = (row: Row, filter: AnalysisFilter) => {
    const at = ancestorIn(row, fieldOf(data, filter.field)?.entity ?? "");
    if (!at) return true;
    const hit = idsOf(at, fieldOf(data, filter.field), includeDerived).some((id) => filter.values.includes(id));
    return filter.operator === AnalysisFilter_Operator.NotIn ? !hit : hit;
  };
  const passed = rows.filter(
    (row) =>
      filters.filter((filter) => fieldOf(data, filter.field)).every((filter) => keeps(row, filter)) &&
      (armed.length === 0 || armed.some((arm) => keeps(row, arm))),
  );
  const computed = computedCounts(data, counts, includeDerived);
  const refusedBy = computed.length > 0 ? holdsOf(data, byKey, computed) : () => [];
  const kept = passed.filter((row) => refusedBy(row).length === 0);
  const byPaper = new Map<string, Row[]>();
  for (const row of kept) byPaper.set(row.paperId, [...(byPaper.get(row.paperId) ?? []), row]);
  const papers = [...byPaper].filter(([, held]) => armed.every((arm) => held.some((row) => keeps(row, arm)))).map(([paperId]) => paperId);
  return { rows, passed, kept, papers, refusedBy };
}

/** The rows and papers a reading keeps. Under `counts`, a paper counts when its kept rows between them keep every arm
 *  the reading sets; with no arm, when it holds a kept row. */
export function keeps(data: RunData, filters: AnalysisFilter[] | Reading, includeDerived = true, counts?: AnalysisCounts): Counts {
  const { rows, kept, papers } = read(data, Array.isArray(filters) ? { filters, arms: [] } : filters, includeDerived, counts);
  return { rows: kept.length, ofRows: rows.length, papers, ofPapers: new Set(rows.map((row) => row.paperId)).size };
}

/** What a selection keeps: its reading over its own `includeDerived` and `counts`. The Studies count and the filter
 *  panel's total both read it. */
export const selectionKeeps = (data: RunData, selection: AnalysisSelection | undefined): Counts =>
  keeps(data, readingOf(selection), selection?.includeDerived ?? false, selection?.counts);

/** The computed counts that leave out a row the reading keeps. */
export function leftOutByCounts(data: RunData, reading: Reading, includeDerived: boolean, counts: AnalysisCounts | undefined): ComputedCount[] {
  const { passed, refusedBy } = read(data, reading, includeDerived, counts);
  const fields = new Set(passed.flatMap((row) => refusedBy(row).map(({ field }) => field)));
  return computedCounts(data, counts, includeDerived).filter(({ field }) => fields.has(field));
}

/** The studies the spec holds that the analysis refuses: those whose arm rows
 *  sit where a computed count field is held. The worker reads each study by its
 *  arm rows and applies no filter, so the filters do not spare a study. */
export function refusedStudies(
  data: RunData,
  studies: { paperId: string; exposedRowId: string; comparatorRowId: string }[],
  includeDerived: boolean,
  counts: AnalysisCounts | undefined,
): { computed: ComputedCount[]; papers: string[] } {
  const computed = computedCounts(data, counts, includeDerived);
  if (computed.length === 0) return { computed: [], papers: [] };
  const byKey = new Map(data.rows.map((row) => [row.key, row]));
  const holds = holdsOf(data, byKey, computed);
  const out = studies.map((study) => ({
    paperId: study.paperId,
    fields: [study.exposedRowId, study.comparatorRowId].flatMap((key) => {
      const row = byKey.get(key);
      return row ? holds(row) : [];
    }),
  }));
  const fields = new Set(out.flatMap((study) => study.fields.map(({ field }) => field)));
  return {
    computed: computed.filter(({ field }) => fields.has(field)),
    papers: out.filter((study) => study.fields.length > 0).map((study) => study.paperId),
  };
}

/** What the spec's studies and the run's rows say of a selection's computed counts: the rows the reading keeps, the
 *  count fields the analysis refuses, whether no study it would read is left, and each study refused with its reason. A
 *  spec that names studies is read by them, as the worker reads it; one that names none, by the run's rows. */
export function checkCounts(data: RunData, selection: AnalysisSelection | undefined, comparability: AnalysisComparability | undefined) {
  const includeDerived = selection?.includeDerived ?? false;
  const reading = readingOf(selection);
  const counted = selectionKeeps(data, selection);
  const held = comparability?.studies ?? [];
  const spec = refusedStudies(data, held, includeDerived, selection?.counts);
  const computed = held.length > 0 ? spec.computed : leftOutByCounts(data, reading, includeDerived, selection?.counts);
  const standing = held.filter((study) => !(comparability?.exclusions ?? []).some((e) => e.paperId === study.paperId));
  const every =
    computed.length > 0 &&
    (held.length > 0 ? standing.length > 0 && standing.every((study) => spec.papers.includes(study.paperId)) : counted.rows === 0 && counted.ofRows > 0);
  const reason = computedReason(computed);
  const refused = new Map(computed.length > 0 ? spec.papers.map((paperId): [string, string] => [paperId, reason[0]!.toUpperCase() + reason.slice(1)]) : []);
  return { rowsKept: counted.rows, papersKept: counted.papers, computed, every, refused };
}

/** A field's name as a reader says it: "n_events" as "n events". */
export const plainOf = (name: string) => name.replaceAll("_", " ");

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A clause's field in which a study's row holds no coded value. */
export type Unsaid = {
  text: string;
  /** The field of the clause or filter, as a reader names it. */
  field: string;
  /** The other fields of the entity that share its printed label and hold a value on the row, as a reader names them. */
  under: string[];
};

/** How a study's rows sit against the question. `fails` holds what a coded value contradicts, `unsaid` the fields in which
 *  a row holds no value, `unread` what the app cannot read for the study, and `unchecked` why the study was not checked, in
 *  whole or in part. */
export type Fit = { fails: string[]; unsaid: Unsaid[]; unread: string[]; unchecked?: string };

/** The studies of the spec a fit reads: those neither left out nor dropped by an overlap. */
const readable = (comparability: AnalysisComparability | undefined) =>
  (comparability?.studies ?? []).filter(
    (study) => !comparability?.exclusions.some((e) => e.paperId === study.paperId) && !comparability?.overlaps.some((o) => o.droppedPaperId === study.paperId),
  );

/** A fit that says every study the spec holds was not checked, and why. */
export const uncheckedFits = (comparability: AnalysisComparability | undefined, why: string): Map<string, Fit> =>
  new Map(readable(comparability).map((study): [string, Fit] => [study.paperId, { fails: [], unsaid: [], unread: [], unchecked: why }]));

/** The question's clauses and filters against the rows each study of the spec names. Without `counts` a study's one row
 *  must satisfy the outcome, both arms and every filter; under `counts` its exposed row the outcome, the exposure and every
 *  filter, and its comparator row the outcome, the comparator and every filter. A field is read from the row, or from the
 *  first ancestor whose entity has the field. A row with no coded value in the field, whether an empty cell, a Missing
 *  value or a term whose code is pending, does not contradict the clause: it is `unsaid`, apart from `fails`. A value the
 *  app cannot compare, a field the row does not reach and a value a rule derived while Values is set to Reported are
 *  `unread`. A study left out or dropped by an overlap has no entry; one whose rows are not in the run is `unchecked`. */
export function fitOf(data: RunData, selection: AnalysisSelection | undefined, comparability: AnalysisComparability | undefined): Map<string, Fit> {
  const out = new Map<string, Fit>();
  if (!selection) return out;
  const includeDerived = selection.includeDerived;
  const byKey = new Map(data.rows.map((row) => [row.key, row]));
  const named = (label: string, filter: AnalysisFilter | undefined) => (filter ? [{ label, filter }] : []);
  const shared = [...named("Outcome", selection.outcome), ...selection.filters.map((filter) => ({ label: "Filter", filter }))];
  const labels = (field: Field | undefined, ids: string[]) => ids.map((id) => labelOf(data, field, id)).join(", ");
  const sayings = (list: { side: string; text: string }[]) => {
    const sides = new Map<string, Set<string>>();
    for (const { side, text } of list) sides.set(text, (sides.get(text) ?? new Set<string>()).add(side));
    return [...sides].map(([text, held]): [string, string] => [held.size > 1 ? "" : [...held][0]!, text]);
  };
  const said = (side: string, text: string) => (side ? `${side}: ${text}` : text);
  for (const study of readable(comparability)) {
    const reads = selection.counts
      ? [
          { side: "The exposed group", key: study.exposedRowId, checks: [...shared, ...named("Exposure", selection.exposure)] },
          { side: "The comparator group", key: study.comparatorRowId, checks: [...shared, ...named("Comparator", selection.comparator)] },
        ]
      : [{ side: "", key: study.rowId, checks: [...shared, ...named("Exposure", selection.exposure), ...named("Comparator", selection.comparator)] }];
    const fails: { side: string; text: string }[] = [];
    const unsaid: (Unsaid & { side: string })[] = [];
    const unread: { side: string; text: string }[] = [];
    const missing: string[] = [];
    for (const { side, key, checks } of reads) {
      const row = byKey.get(key);
      if (!row) {
        missing.push(side ? side.toLowerCase().replace(/^the /, "") : "row");
        continue;
      }
      const chain = chainOf(byKey, row);
      for (const { label: clause, filter } of checks) {
        const plain = plainOf(filter.field);
        const label = clause === "Filter" ? plain : plain.toLowerCase() === clause.toLowerCase() ? clause : `${clause} (${plain})`;
        // The rows, from this one up, whose entity has the field. The nearest that holds a value is read, as the worker reads it;
        // none that does leaves the nearest, which holds no value.
        const candidates = chain.flatMap((at) => data.fields.filter((f) => f.name === filter.field && f.entity === at.entity).map((f) => ({ at, field: f })));
        const found = candidates.find(({ at, field }) => idsOf(at, field, true).length > 0) ?? candidates[0];
        if (!found) {
          unread.push({ side, text: data.fields.some((f) => f.name === filter.field) ? `This study has no ${plain} field, so the app can't check it.` : `The schema has no ${plain} field, so the app can't check it.` });
          continue;
        }
        const { at, field } = found;
        // With Values on Reported the worker does not see a value a rule derived, and refuses a study whose derived value contradicts the question.
        const derivedOff = !includeDerived && field.derived;
        const ids = idsOf(at, field, true);
        const own = at.printed?.[field.name] ?? [];
        if (ids.length === 0 && field.vocabulary === "" && own.length > 0) {
          unread.push({ side, text: `${cap(plain)} has no fixed list of values, so the app can't check it.` });
          continue;
        }
        if (ids.length === 0) {
          const printedField = field.printedField;
          const others = printedField
            ? data.fields.filter((g) => g.entity === field.entity && g.name !== field.name && g.printedField === printedField && idsOf(at, g, includeDerived).length > 0).map((g) => plainOf(g.name))
            : [];
          const words = [...new Set(own.concat(printedField ? (at.printed?.[printedField] ?? []) : []))].join(", ");
          const pending = own.length > 0;
          const then = [
            pending && ` Its code is pending: the paper printed "${own.join(", ")}".`,
            others.length > 0 && ` The same printed words are coded under ${others.join(", ")}.`,
            !pending && others.length === 0 && words && ` The paper printed "${words}".`,
          ]
            .filter(Boolean)
            .join("");
          unsaid.push({ side, text: `${label} has no value.${then}`, field: plain, under: others });
          continue;
        }
        const hit = ids.some((id) => filter.values.includes(id));
        const drops = filter.operator === AnalysisFilter_Operator.NotIn;
        if (hit === drops) {
          fails.push({ side, text: `${label} is ${labels(field, ids)}${derivedOff ? ", a value a rule computed" : ""}, and the question ${drops ? "drops" : "keeps"} ${labels(field, filter.values)}.` });
        } else if (derivedOff) {
          unread.push({ side, text: `${cap(plain)} is computed by a rule, and Values is set to Reported, so the app can't check it.` });
        }
      }
    }
    const merged = new Map<string, Unsaid>();
    for (const [side, text] of sayings(unsaid)) {
      const first = unsaid.find((u) => u.text === text)!;
      merged.set(said(side, text), { text: said(side, text), field: first.field, under: first.under });
    }
    out.set(study.paperId, {
      fails: sayings(fails).map(([side, text]) => said(side, text)),
      unsaid: [...merged.values()],
      unread: sayings(unread).map(([side, text]) => said(side, text)),
      unchecked: missing.length === 0 ? undefined : missing.length === reads.length ? "Its rows are not in the run." : `Its ${missing.join(" and ")} is not in the run, so only the other was checked.`,
    });
  }
  return out;
}

export const keepsText = ({ rows, ofRows, papers, ofPapers }: Counts) =>
  `Keeps ${rows} of ${ofRows} rows · ${papers.length} of ${ofPapers} papers`;

/** The share as "98% of rows". */
export const filledText = (fill: number) => `${Math.round(fill * 100)}% of rows`;

/** Filled in under a fifth of its rows. */
export const isSparse = (fill: number | undefined) => fill !== undefined && fill < 0.2;

/** The field's values in a filter, as words: "is not" for a `NotIn`. */
export const filterText = (data: RunData | undefined, filter: AnalysisFilter | undefined): string => {
  if (!filter) return "Not set";
  const field = data && fieldOf(data, filter.field);
  const labels = filter.values.map((id) => labelOf(data, field, id)).join(", ");
  return filter.operator === AnalysisFilter_Operator.NotIn ? `not ${labels}` : labels;
};

/** The fields the panel offers, in groups: the required ones first, then each
 *  entity's. A filter's values are vocabulary entry ids, so only fields with a
 *  vocabulary are offered, and none a clause or filter already uses. */
export function groupsOf(fields: Field[], taken: ReadonlySet<string>): { title: string; fields: Field[] }[] {
  const free = fields.filter((field) => field.vocabulary !== "" && !taken.has(field.name));
  const usual = free.filter((field) => field.required);
  const entities = [...new Set(free.map((field) => field.entity))];
  return [
    { title: "Usual fields", fields: usual },
    ...entities.map((entity) => ({
      title: entity,
      fields: free.filter((field) => field.entity === entity && !field.required),
    })),
  ].filter((group) => group.fields.length > 0);
}

export type Clause = "outcome" | "exposure" | "comparator";

export const CLAUSES: [Clause, string, AnalysisSpec_Part][] = [
  ["outcome", "Outcome", AnalysisSpec_Part.Outcome],
  ["exposure", "Exposure", AnalysisSpec_Part.Exposure],
  ["comparator", "Comparator", AnalysisSpec_Part.Comparator],
];

/** The exposure's pair is the comparator, and the comparator's the exposure. */
export const pairOf = (selection: AnalysisSelection, clause: Clause) =>
  clause === "exposure" ? selection.comparator : clause === "comparator" ? selection.exposure : undefined;

/** What a filter panel edits: a clause, a filter by its field, or a filter yet to be added. */
export type Slot = { kind: "clause"; clause: Clause } | { kind: "filter"; field: string } | { kind: "add" };

/** The filter a slot holds in `selection`. */
export const slotFilter = (selection: AnalysisSelection | undefined, slot: Slot): AnalysisFilter | undefined =>
  slot.kind === "clause" ? selection?.[slot.clause] : slot.kind === "filter" ? selection?.filters.find((filter) => filter.field === slot.field) : undefined;

/** The slot's other arm, when `counts` lets the two arms share a field. */
const armPair = (selection: AnalysisSelection | undefined, slot: Slot) =>
  selection?.counts && slot.kind === "clause" ? pairOf(selection, slot.clause) : undefined;

/** The fields other clauses and filters use, which the slot's panel does not offer: the slot's own field is free, and
 *  under counts so is the other arm's, since the arms may share a field. */
export const takenBy = (selection: AnalysisSelection | undefined, slot: Slot): Set<string> => {
  const own = slotFilter(selection, slot);
  const pair = armPair(selection, slot);
  return new Set(filtersOf(selection).filter((filter) => filter !== own && filter !== pair).map((filter) => filter.field));
};

/** The other arm and the values it keeps of `field`, under counts: no value sits in both arms. */
export const usedBy = (selection: AnalysisSelection | undefined, slot: Slot, field: string): { arm: string; values: string[] } | undefined => {
  const pair = armPair(selection, slot);
  return pair?.field === field && slot.kind === "clause" ? { arm: slot.clause === "exposure" ? "Comparator" : "Exposure", values: pair.values } : undefined;
};

const sameFilter = (a: AnalysisFilter | undefined, b: AnalysisFilter | undefined) =>
  a?.field === b?.field && a?.operator === b?.operator && a?.values.length === b?.values.length && (a?.values ?? []).every((value) => b?.values.includes(value));

/** Whether `working` differs from the filter its panel opened on. */
export const changedBy = (opened: AnalysisFilter | undefined, working: AnalysisFilter | undefined) => !sameFilter(opened, working);

/** The filter a panel writes when it closes, or undefined for no write. A field the member chose gives the working filter
 *  whole, unless another clause or filter now uses it (`usedElsewhere`) or the slot, empty when the panel opened, has been
 *  filled since. The field the panel opened on gives the saved filter with the values the member ticked added, those they
 *  unticked removed, and the operator replaced only if they flipped it, unless the saved slot holds another field now, as
 *  when a previewed proposal moved it. */
export const panelChange = (
  saved: AnalysisFilter | undefined,
  opened: AnalysisFilter | undefined,
  working: AnalysisFilter,
  usedElsewhere: ReadonlySet<string> = new Set(),
): AnalysisFilter | undefined => {
  if (working.values.length === 0) return undefined;
  if (!opened || working.field !== opened.field) return usedElsewhere.has(working.field) || (!opened && saved) ? undefined : { ...working, acts: [] };
  if (saved?.field !== opened.field) return undefined;
  const removed = opened.values.filter((value) => !working.values.includes(value));
  const added = working.values.filter((value) => !opened.values.includes(value));
  const values = [...saved.values.filter((value) => !removed.includes(value)), ...added.filter((value) => !saved.values.includes(value))];
  const next = { ...saved, values, operator: working.operator === opened.operator ? saved.operator : working.operator };
  return values.length === 0 || sameFilter(saved, next) ? undefined : next;
};

/** The selection a panel's close would leave: `panelChange` applied to the slot, a clause set, a filter replaced in
 *  place, or one appended. When it writes nothing, the selection as it stands. */
export const panelSelection = (
  selection: AnalysisSelection | undefined,
  slot: Slot,
  opened: AnalysisFilter | undefined,
  working: AnalysisFilter | undefined,
): AnalysisSelection | undefined => {
  const next = selection && working && panelChange(slotFilter(selection, slot), opened, working, takenBy(selection, slot));
  if (!selection || !next) return selection;
  if (slot.kind === "clause") return { ...selection, [slot.clause]: next };
  return { ...selection, filters: slot.kind === "add" ? [...selection.filters, next] : selection.filters.map((filter) => (filter.field === slot.field ? next : filter)) };
};

/** A field's values in the order a card lists them: those matching `needle` first, then by rows, the ones holding none left out. */
export const topValues = (stats: FieldStats, needle: string, n = 3): { top: FieldValue[]; more: number } => {
  const held = stats.values.filter((value) => value.rows > 0);
  const hit = (value: FieldValue) => needle !== "" && value.label.toLowerCase().includes(needle);
  const ordered = [...held].sort((a, b) => Number(hit(b)) - Number(hit(a)) || b.rows - a.rows);
  return { top: ordered.slice(0, n), more: Math.max(0, ordered.length - n) };
};

/** The top values as a line: "Severe 118 · Mild 64 · +6 more". */
export const topText = ({ top, more }: { top: FieldValue[]; more: number }): string =>
  top.length === 0 ? "No rows hold a value" : [...top.map((value) => `${value.label} ${value.rows}`), ...(more > 0 ? [`+${more} more`] : [])].join(" · ");

/** Whether a field answers the panel's search: by its name, reader name or description, or by any of its values' labels. */
export const fieldMatches = (field: Field, stats: FieldStats, needle: string): boolean =>
  needle === "" ||
  [field.name, plainOf(field.name), field.description, ...stats.values.map((value) => value.label)].some((text) => text.toLowerCase().includes(needle));

/** A field's values for the panel's table, in vocabulary order: those with rows, the ones `held` holds, and those whose
 *  label matches `needle`, or every value with `all`; and how many it leaves out. */
export const valuesShown = (values: FieldValue[], held: string[], needle: string, all: boolean): { shown: FieldValue[]; hidden: number } => {
  const shown = values.filter((value) => all || value.rows > 0 || held.includes(value.id) || (needle !== "" && value.label.toLowerCase().includes(needle)));
  return { shown, hidden: values.length - shown.length };
};
