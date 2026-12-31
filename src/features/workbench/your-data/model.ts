import { counted, runFieldNames, type RunTerms } from "@metacensus/library-ui";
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
import { derived as frameDerives } from "@metacensus/library-api/analysis";
import { UNREAD, termsOf } from "@/features/extraction";
import { countFieldsOf } from "../spec/counts";

/** A field of the run's schema, as its frame names it. */
export type Field = {
  name: string;
  /** The engine's type: "integer" and "quantity" fields can hold counts. */
  type: string;
  /** The frame's entity that holds it. */
  entity: string;
  description: string;
  required: boolean;
  /** A value the run calculated or inferred, not one the paper reports. */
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
  /** Each field's number values, those the paper gave as numbers. */
  numbers?: Record<string, number[]>;
};

/** What the run routes hold of a run at one schema version. */
export type RunData = {
  /** Each entity's parent, as the frame names it: empty for a top-level entity. */
  parents: Record<string, string>;
  fields: Field[];
  /** The fields that can hold a count: the integers and quantities. */
  countFields: string[];
  rows: Row[];
  /** Each vocabulary's entries, in order: `Vocabulary.name` to `[id, label]`. */
  vocabularies: Record<string, [string, string][]>;
  terms: RunTerms;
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

/** What a reading keeps; `total` is the kept rows' sum of the field a selection totals, absent when it totals none. */
export type Counts = { rows: number; ofRows: number; papers: string[]; ofPapers: number; total?: number };

/** What the reads give a run's data: its vocabularies and results. */
export type RunReads = {
  listVocabularies: (req: { topicId: string; runId: string }) => Promise<Vocabulary[]>;
  getResult: (req: { topicId: string; runId: string; resultId: string }) => Promise<Result>;
  listResults: (req: { topicId: string; runId: string }) => Promise<ResultSummary[]>;
};

/** The most results read at once. */
const READS_AT_ONCE = 6;

/** A value's id: the vocabulary entry a term names. A pending term, which names
 *  none, and a value of a field with no vocabulary have no id, since a filter's
 *  values are entry ids. */
const idOf = (value: Value): string | undefined => (value.kind === Value_Kind.Term ? value.term?.id || undefined : undefined);

/** A value's number: the number a paper gave, none for any other kind or an unreadable one. */
const numberOf = (value: Value): number[] => {
  const n = value.kind === Value_Kind.Number ? Number(value.number) : NaN;
  return Number.isFinite(n) ? [n] : [];
};

export const dataOf = (run: Run, schemaVersion: string, vocabularies: Vocabulary[], results: Result[], terms: RunTerms = termsOf(run, vocabularies)): RunData => {
  const frame = run.frames.find((f) => f.version === schemaVersion);
  const entities = frame?.entities ?? [];
  return {
    parents: Object.fromEntries(entities.map((entity) => [entity.name, entity.parent])),
    fields: entities.flatMap((entity) =>
      entity.fields.map((field) => ({
        name: field.name,
        type: field.type,
        entity: entity.name,
        description: field.description,
        required: field.required,
        derived: frame !== undefined && frameDerives(frame, entity.name, field.name),
        vocabulary: field.vocabulary,
        printedField: field.printedField,
      })),
    ),
    countFields: countFieldsOf(entities),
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
            row.cells.map((cell) => [cell.field, cell.values.filter((value) => value.kind !== Value_Kind.Missing).map((value) => terms.value(value, { term: "printed" })).filter(Boolean)]),
          ),
          numbers: Object.fromEntries(row.cells.map((cell) => [cell.field, cell.values.flatMap(numberOf)])),
        })),
      ),
    vocabularies: Object.fromEntries(
      vocabularies.map((v) => [v.name, v.entries.map((entry): [string, string] => [entry.id, entry.label])]),
    ),
    terms,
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

/** An entry's words: its label, a retired id as the entry that replaces it. */
export const labelOf = (data: RunData | undefined, field: Field | undefined, id: string): string =>
  (data?.terms ?? UNREAD).entry(field?.vocabulary ?? "", id).text;

/** A field's name for a member, as the run's terms word it; its entity is unknown while the data is unread. */
export const fieldName = (data: RunData | undefined, name: string): string => runFieldNames((data && fieldOf(data, name)?.entity) || "", [name])[0];

/** The entry ids a row holds for a field. A derived field holds none while the
 *  selection keeps only what the papers report. */
const idsOf = (row: Row, field: Field | undefined, includeDerived: boolean): string[] =>
  !field || (!includeDerived && field.derived) ? [] : (row.cells[field.name] ?? []);

/** A field's fill, its vocabulary's entries with the rows and papers that hold
 *  each, and the rows holding any other id, counted from the run's results. */
export function statsOf(data: RunData, field: Field, includeDerived = true): FieldStats {
  const rows = data.rows.filter((row) => row.entity === field.entity);
  const listed = data.vocabularies[field.vocabulary] ?? [];
  const known = new Set(listed.map(([id]) => id));
  const held = new Map<string, { rows: number; papers: Set<string> }>();
  const unlisted = { rows: 0, retired: new Set<string>(), never: new Set<string>() };
  let filled = 0;
  for (const row of rows) {
    const ids = new Set(idsOf(row, field, includeDerived));
    if (ids.size > 0) filled++;
    const others = [...ids].filter((id) => !known.has(id));
    if (others.length > 0) unlisted.rows++;
    for (const id of others) unlisted[data.terms.entry(field.vocabulary, id).retired ? "retired" : "never"].add(id);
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

/** A value of a filter the API refuses: `why` is the reason it was retired, and `replacement` the current entry that replaces it, if any. */
export type Refused = { id: string; reason: "retired" | "never"; why?: string; replacement?: { id: string; label: string } };

/** The values of a filter the API refuses: those no current entry holds of the vocabulary of any field of its name.
 *  A field with no vocabulary has its values unchecked. */
export function refusedOf(data: RunData | undefined, filter: AnalysisFilter): Refused[] {
  if (!data) return [];
  const names = [...new Set(data.fields.filter((f) => f.name === filter.field && f.vocabulary !== "").map((f) => f.vocabulary))];
  return filter.values.flatMap((id): Refused[] => {
    const read = names.map((name) => data.terms.entry(name, id));
    if (read.length === 0 || read.some((r) => r.status === "listed" && !r.retired)) return [];
    const folded = read.find((r) => r.retired);
    if (!folded?.retired) return [{ id, reason: "never" }];
    return [{ id, reason: "retired", why: folded.retired.text, ...(folded.status === "listed" && { replacement: { id: folded.id, label: folded.text } }) }];
  });
}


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

/** Each refused value as a member tells it apart, without its id: the paper's own printed spelling where a row holding only that value carries one,
 *  else its kind; a name that several refused values share is numbered among them. */
export function refusedLabels(data: RunData, field: Field | undefined, refused: Refused[]): string[] {
  const kind = ({ reason }: Refused) => (reason === "retired" ? "Retired value" : "Unlisted value");
  const spelled = (id: string) =>
    data.rows
      .filter((row) => field !== undefined && row.entity === field.entity && row.cells[field.name]?.length === 1 && row.cells[field.name]![0] === id)
      .flatMap((row) => row.printed?.[field!.name] ?? [])
      .find(Boolean);
  const names = refused.map((r) => spelled(r.id) || kind(r));
  const seen = new Map<string, number>();
  return names.map((name) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return names.filter((o) => o === name).length > 1 ? `${name} ${n}` : name;
  });
}

/** What a member reads of a value a saved filter holds that the API refuses. */
export const refusedText = ({ reason, why, replacement }: Refused): string =>
  `A value ${reason === "retired" ? `was retired from the list${why ? ` (${why})` : ""}` : "was never in the list"}${replacement ? `, and “${replacement.label}” replaces it` : ""}. Choose a value to replace it: no change to this analysis saves while it holds it.`;

/** What a member reads of the clauses and filters, each by its label, that hold values the API refuses. */
export const refusedAlert = (held: { label: string; refused: Refused[] }[]): string =>
  cap(
    `${listedText(held.map(({ label, refused }) => `${label} holds ${refused.length === 1 ? "a value" : `${refused.length} values`}`))}, which ${
      held.length === 1 ? "its list doesn't" : "their lists don't"
    } offer. No change to this analysis saves until ${held.flatMap((h) => h.refused).length === 1 ? "it is" : "each is"} replaced: open it and choose another value.`,
  );

/** A clause, filter or counts field of a selection that names a field the run's frame does not hold. */
export type Stale = { kind: "clause"; clause: Clause; field: string } | { kind: "filter"; field: string } | { kind: "counts"; role: CountRole; field: string };

/** What a line says of a field the run's frame does not hold. */
export const STALE_LINE = "This run no longer has this field";

/** What a member reads for the part of the selection a stale field sits in. */
const staleLabel = (stale: Stale): string => {
  const names = Object.fromEntries(CLAUSES.map(([key, label]) => [key, label]));
  return stale.kind === "clause" ? names[stale.clause]! : stale.kind === "filter" ? "A filter" : `The ${stale.role} count`;
};

/** The fields a selection names that the run's frame does not hold, in the order the section shows them: the clauses,
 *  the filters, then the counts. Nothing is stale before the frame is read. */
export const staleOf = (data: RunData | undefined, selection: AnalysisSelection | undefined): Stale[] => {
  if (!data || !selection) return [];
  const missing = (field: string) => !fieldOf(data, field);
  return [
    ...CLAUSES.flatMap(([clause]) => {
      const filter = selection[clause];
      return filter && missing(filter.field) ? [{ kind: "clause" as const, clause, field: filter.field }] : [];
    }),
    ...selection.filters.filter((filter) => missing(filter.field)).map((filter) => ({ kind: "filter" as const, field: filter.field })),
    ...(["events", "total"] as const).flatMap((role) => (selection.counts && missing(selection.counts[role]) ? [{ kind: "counts" as const, role, field: selection.counts[role] }] : [])),
  ];
};

/** What a member reads of the stale fields: which part names each, and what to do. */
export const staleAlert = (stale: Stale[], name: (field: string) => string = (field) => field): string =>
  cap(
    `${listedText(stale.map((item, at) => `${at === 0 ? staleLabel(item) : staleLabel(item).toLowerCase()} names “${name(item.field)}”`))}, which this run no longer holds. No change to this analysis saves until ${
      stale.length === 1 ? "it is" : "each is"
    } replaced or removed.`,
  );

/** The selection's clauses and filters, in the order the canvas shows them. */
export const filtersOf = (selection: AnalysisSelection | undefined): AnalysisFilter[] =>
  selection
    ? [selection.outcome, selection.exposure, selection.comparator, ...selection.filters].filter(
        (filter): filter is AnalysisFilter => filter !== undefined,
      )
    : [];

/** The values a selection reads: reported ones, or those and the ones the run derived. */
export const VALUES = { reported: "Reported", derived: "Reported and derived" } as const;

const depth = (data: RunData, entity: string): number => (data.parents[entity] ? 1 + depth(data, data.parents[entity]!) : 0);

/** How a selection's two counts read for a reader: "events" or "total". */
type CountRole = "events" | "total";

/** A count field the run derived, which a selection keeping reported values cannot read. */
export type DerivedCount = { role: CountRole; field: string };

/** The selection's count fields the run derived, when it keeps reported values only. */
const derivedCounts = (data: RunData, counts: AnalysisCounts | undefined, includeDerived: boolean): DerivedCount[] =>
  includeDerived || !counts
    ? []
    : (["events", "total"] as const).flatMap((role) => (fieldOf(data, counts[role])?.derived ? [{ role, field: counts[role] }] : []));

/** What a member reads for a study, or every study, a derived count leaves out. */
export const derivedReason = (derived: DerivedCount[]): string => {
  const named = derived.map(({ role, field }) => `the ${role} count (${field})`);
  return `${named.join(" and ")} ${named.length === 1 ? "is" : "are"} derived from the paper rather than reported in it, and Values is set to "${VALUES.reported}".`;
};

/** What a member can change to read the studies a derived count leaves out. */
export const derivedChange = `Under Your data, set Values to "${VALUES.derived}" or choose other Counts.`;

/** Whether a field of this name sits on the entity or one above it. A filter reads a row's own cells, else its nearest
 *  ancestor's that names the field. */
const reaches = (data: RunData, entity: string, name: string): boolean => {
  for (let at: string | undefined = entity; at; at = data.parents[at]) if (data.fields.some((f) => f.entity === at && f.name === name)) return true;
  return false;
};

/** The entities that can hold a study's row. Under `counts`, those that themselves hold both count fields: the contract
 *  refuses a count the row's entity lacks. Without it, every entity. Under `counts` that no entity holds both fields of,
 *  every entity, since the counts check says the counts do not fit. */
const pooled = (data: RunData, counts: AnalysisCounts | undefined): string[] => {
  const all = Object.keys(data.parents);
  if (!counts) return all;
  const holding = all.filter((entity) => [counts.events, counts.total].every((name) => data.fields.some((f) => f.entity === entity && f.name === name)));
  return holding.length > 0 ? holding : all;
};

/** The pooled entities that remain once each filter in turn has narrowed them to those that reach its field, and the
 *  fields that would leave none: a field the schema lacks narrows nothing, and is for the API to refuse. */
const narrowed = (data: RunData, counts: AnalysisCounts | undefined, filters: AnalysisFilter[]) => {
  let entities = pooled(data, counts);
  const unread = new Set<string>();
  for (const { field } of filters) {
    if (!data.fields.some((f) => f.name === field)) continue;
    const reached = entities.filter((entity) => reaches(data, entity, field));
    if (reached.length === 0) unread.add(field);
    else entities = reached;
  }
  return { entities, unread };
};

/** The names of the fields the analysis cannot read with this selection: the question's clauses and then its filters, in
 *  the canvas's order, each narrow the entities that can hold a study's row to those that reach its field, and one that
 *  would leave none is unread and narrows nothing. */
export const unreadOf = (data: RunData, selection: AnalysisSelection | undefined): ReadonlySet<string> =>
  narrowed(data, selection?.counts, filtersOf(selection)).unread;

/** Whether the analysis can read a field of this name beside the selection's other clauses and filters, leaving out the
 *  slot's own and every one it cannot read. */
export const readableBy = (data: RunData, selection: AnalysisSelection | undefined, slot: Slot): ((name: string) => boolean) => {
  const own = slotFilter(selection, slot);
  const unread = unreadOf(data, selection);
  const { entities } = narrowed(
    data,
    selection?.counts,
    filtersOf(selection).filter((filter) => filter !== own && !unread.has(filter.field)),
  );
  return (name) => entities.some((entity) => reaches(data, entity, name));
};

/** Why the panel lists fields apart from the rest, and what it says once beneath. */
export const UNREAD_TITLE = "Can't be used with this question";
export const UNREAD_REASON = "The analysis reads each study's row and the rows above it, and these fields sit on other rows.";

/** What a member reads of a saved field the analysis cannot read with the question. */
export const unreadText = (filter: AnalysisFilter, clause: boolean): string =>
  `The analysis can't read this field with this question: it sits on rows beside those it reads, so it ${
    filter.operator === AnalysisFilter_Operator.In ? "keeps" : "drops"
  } no row by it. ${clause ? "Choose another field." : "Choose another field or remove the filter."}`;

/** The filters every candidate row keeps, under `counts` the arms of which it keeps one, and the fields of either the
 *  analysis cannot read, which hold no value on any row. */
export type Reading = { filters: AnalysisFilter[]; arms: AnalysisFilter[]; unread: ReadonlySet<string> };

/** How a selection reads its rows. Without `counts`, every clause and filter
 *  must keep a row. Under `counts`, the outcome and every filter must, and the
 *  exposure or the comparator: the arms may share a field. */
export const readingOf = (data: RunData, selection: AnalysisSelection | undefined): Reading => {
  const unread = unreadOf(data, selection);
  return selection?.counts
    ? {
        filters: [selection.outcome, ...selection.filters].filter((filter): filter is AnalysisFilter => filter !== undefined),
        arms: [selection.exposure, selection.comparator].filter((filter): filter is AnalysisFilter => filter !== undefined),
        unread,
      }
    : { filters: filtersOf(selection), arms: [], unread };
};

/** The ancestors of a row, itself first. */
const chainOf = (byKey: Map<string, Row>, row: Row): Row[] => {
  const chain: Row[] = [];
  for (let at: Row | undefined = row; at; at = byKey.get(at.parentKey)) chain.push(at);
  return chain;
};

/** Which of the derived count fields a row holds: its entity or an ancestor's holds the field, or a row of the
 *  field's entity sits beneath it. */
const holdsOf = (data: RunData, byKey: Map<string, Row>, derived: DerivedCount[]) => {
  const entities = new Map(derived.map(({ field }) => [field, fieldOf(data, field)!.entity]));
  const above = new Map(derived.map(({ field }) => [field, new Set<string>()]));
  for (const row of data.rows)
    for (const [field, entity] of entities)
      if (row.entity === entity) for (const at of chainOf(byKey, row)) above.get(field)!.add(at.key);
  return (row: Row): DerivedCount[] => derived.filter(({ field }) => above.get(field)!.has(row.key) || chainOf(byKey, row).some((at) => at.entity === entities.get(field)));
};

/** The rows of the deepest entity that holds a filtered field (of all rows
 *  when nothing is filtered), the ones every filter keeps, and the ones that
 *  also keep clear of a derived count. A row passes a filter on its own
 *  entity by its own cells, and a filter on an ancestor entity through the
 *  row's parent chain. A filter on an entity that is neither is not applied:
 *  the counts are the results' view, and the contract's own count before a save
 *  is a gap. A filter on a field the analysis cannot read places no entity and
 *  reads as a field with no value: an In keeps no row, an is not keeps every one.
 *  Under `counts` with reported values only, a row is also not kept when its
 *  entity, an ancestor's or a descendant's holds a count field the run derived,
 *  since the analysis refuses its count. */
function read(data: RunData, { filters, arms, unread }: Reading, includeDerived: boolean, counts: AnalysisCounts | undefined) {
  const armed = counts ? arms : [];
  const placed = [...filters, ...armed].flatMap((filter) => {
    const field = fieldOf(data, filter.field);
    return field && !unread.has(filter.field) ? [{ filter, entity: field.entity }] : [];
  });
  const target = placed.map((p) => p.entity).sort((a, b) => depth(data, b) - depth(data, a))[0];
  const rows = target === undefined ? data.rows : data.rows.filter((row) => row.entity === target);
  const byKey = new Map(data.rows.map((row) => [row.key, row]));
  const ancestorIn = (row: Row, entity: string): Row | undefined => chainOf(byKey, row).find((at) => at.entity === entity);
  const keeps = (row: Row, filter: AnalysisFilter) => {
    if (unread.has(filter.field)) return filter.operator !== AnalysisFilter_Operator.In;
    const at = ancestorIn(row, fieldOf(data, filter.field)?.entity ?? "");
    if (!at) return true;
    const hit = idsOf(at, fieldOf(data, filter.field), includeDerived).some((id) => filter.values.includes(id));
    return filter.operator === AnalysisFilter_Operator.In ? hit : !hit;
  };
  const passed = rows.filter(
    (row) =>
      filters.filter((filter) => fieldOf(data, filter.field)).every((filter) => keeps(row, filter)) &&
      (armed.length === 0 || armed.some((arm) => keeps(row, arm))),
  );
  const derived = derivedCounts(data, counts, includeDerived);
  const refusedBy = derived.length > 0 ? holdsOf(data, byKey, derived) : () => [];
  const kept = passed.filter((row) => refusedBy(row).length === 0);
  const byPaper = new Map<string, Row[]>();
  for (const row of kept) (byPaper.get(row.paperId) ?? byPaper.set(row.paperId, []).get(row.paperId)!).push(row);
  const papers = [...byPaper].filter(([, held]) => armed.every((arm) => held.some((row) => keeps(row, arm)))).map(([paperId]) => paperId);
  return { rows, passed, kept, papers, refusedBy };
}

/** The rows and papers a reading keeps. Under `counts`, a paper counts when its kept rows between them keep every arm
 *  the reading sets; with no arm, when it holds a kept row. */
export function keeps(data: RunData, filters: AnalysisFilter[] | Reading, includeDerived = true, counts?: AnalysisCounts, tally?: string): Counts {
  const { rows, kept, papers } = read(data, Array.isArray(filters) ? { filters, arms: [], unread: new Set() } : filters, includeDerived, counts);
  const kind = { rows: kept.length, ofRows: rows.length, papers, ofPapers: new Set(rows.map((row) => row.paperId)).size };
  return tally ? { ...kind, total: totalOf(kept, tally) } : kind;
}

/** The sum of a field's numbers over the rows, each row's own alone: a number a parent holds is not added once for each child. A
 *  row with none adds nothing. */
const totalOf = (rows: Row[], field: string): number => rows.reduce((sum, row) => sum + (row.numbers?.[field] ?? []).reduce((a, b) => a + b, 0), 0);

export const selectionKeeps = (data: RunData, selection: AnalysisSelection | undefined): Counts =>
  keeps(data, readingOf(data, selection), selection?.includeDerived ?? false, selection?.counts, selection?.tally || undefined);

/** What each group's info button says. */
export const QUESTION_INFO =
  "Outcome, exposure and comparator say what is counted and which two groups are compared: the outcome's events in the exposure's rows, against the comparator's.";
export const FILTERS_INFO =
  "A filter narrows which rows count at all, in both groups. A row it leaves out is in neither the exposure nor the comparator.";

/** What one arm keeps under the whole selection: the selection with the other arm set aside, read as `selectionKeeps` reads it. */
export const armKeeps = (data: RunData, selection: AnalysisSelection | undefined, clause: "exposure" | "comparator"): Counts =>
  selectionKeeps(data, selection && { ...selection, [clause === "exposure" ? "comparator" : "exposure"]: undefined });

/** `AnalysisSelection.tally` for no total. */
export const NONE_TALLY = "";

/** The words a selection's tally field goes by in a line, undefined for none. */
export const tallyWords = (data: RunData | undefined, selection: AnalysisSelection | undefined): string | undefined =>
  selection?.tally ? fieldName(data, selection.tally) : undefined;

/** The total a reading keeps of the field a selection totals, as words, the field named as the caller names it: " · 40 events"; none when it totals none. */
const totalText = (total: number | undefined, field: string | undefined) => (total === undefined || !field ? "" : ` · ${total} ${field}`);

/** An arm's keeps as a line says it: "812 rows · 31 papers", and under a tally `field`, " · 40 n events". */
export const armText = ({ rows, papers, total }: Counts, field?: string): string =>
  `${counted(rows, "row", "rows")} · ${counted(papers.length, "paper", "papers")}${totalText(total, field)}`;

/** The derived counts that leave out a row the reading keeps. */
export function leftOutByCounts(data: RunData, reading: Reading, includeDerived: boolean, counts: AnalysisCounts | undefined): DerivedCount[] {
  const { passed, refusedBy } = read(data, reading, includeDerived, counts);
  const fields = new Set(passed.flatMap((row) => refusedBy(row).map(({ field }) => field)));
  return derivedCounts(data, counts, includeDerived).filter(({ field }) => fields.has(field));
}

/** The derived counts that leave out a row the selection keeps. */
export const selectionLeftOut = (data: RunData, selection: AnalysisSelection | undefined): DerivedCount[] =>
  leftOutByCounts(data, readingOf(data, selection), selection?.includeDerived ?? false, selection?.counts);

/** The studies the spec holds that the analysis refuses: those whose arm rows
 *  sit where a derived count field is held. The worker reads each study by its
 *  arm rows and applies no filter, so the filters do not spare a study. */
export function refusedStudies(
  data: RunData,
  studies: { paperId: string; exposedRowId: string; comparatorRowId: string }[],
  includeDerived: boolean,
  counts: AnalysisCounts | undefined,
): { derived: DerivedCount[]; papers: string[] } {
  const derived = derivedCounts(data, counts, includeDerived);
  if (derived.length === 0) return { derived: [], papers: [] };
  const byKey = new Map(data.rows.map((row) => [row.key, row]));
  const holds = holdsOf(data, byKey, derived);
  const out = studies.map((study) => ({
    paperId: study.paperId,
    fields: [study.exposedRowId, study.comparatorRowId].flatMap((key) => {
      const row = byKey.get(key);
      return row ? holds(row) : [];
    }),
  }));
  const fields = new Set(out.flatMap((study) => study.fields.map(({ field }) => field)));
  return {
    derived: derived.filter(({ field }) => fields.has(field)),
    papers: out.filter((study) => study.fields.length > 0).map((study) => study.paperId),
  };
}

/** What the spec's studies and the run's rows say of a selection's derived counts: the rows the reading keeps, the
 *  count fields the analysis refuses, whether no study it would read is left, whether it is read by the run's rows,
 *  and each study refused with its reason. A spec with a study standing is read by its studies, as the worker reads
 *  it; one with none standing, whether it names none or the member left out each it names, by the run's rows. */
export function checkCounts(data: RunData, selection: AnalysisSelection | undefined, comparability: AnalysisComparability | undefined) {
  const includeDerived = selection?.includeDerived ?? false;
  const counted = selectionKeeps(data, selection);
  const held = comparability?.studies ?? [];
  const spec = refusedStudies(data, held, includeDerived, selection?.counts);
  const standing = held.filter((study) => !(comparability?.exclusions ?? []).some((e) => e.paperId === study.paperId));
  const byRows = standing.length === 0;
  const derived = byRows ? leftOutByCounts(data, readingOf(data, selection), includeDerived, selection?.counts) : spec.derived;
  const every =
    derived.length > 0 && (byRows ? counted.rows === 0 && counted.ofRows > 0 : standing.every((study) => spec.papers.includes(study.paperId)));
  // `derivedReason` answers a sentence even for no derived count, and is read only for `spec.papers`, which is then empty.
  const reason = cap(derivedReason(spec.derived));
  const refused = new Map(spec.papers.map((paperId): [string, string] => [paperId, reason]));
  return { rowsKept: counted.rows, papersKept: counted.papers, derived, every, byRows, refused };
}

export const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A clause's field in which a study's row holds no coded value. */
type Unsaid = {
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
 *  app cannot compare, a field the row does not reach and a value the run derived while Values is set to Reported are
 *  `unread`. A study left out or dropped by an overlap has no entry; one whose rows are not in the run is `unchecked`. */
export function fitOf(data: RunData, selection: AnalysisSelection | undefined, comparability: AnalysisComparability | undefined): Map<string, Fit> {
  const out = new Map<string, Fit>();
  if (!selection) return out;
  const includeDerived = selection.includeDerived;
  const unreadFields = unreadOf(data, selection);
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
    for (const { side, key, checks: all } of reads) {
      // A field the analysis cannot read with the question is the question's fault, which the chip says, not the study's.
      const checks = all.filter(({ filter }) => !unreadFields.has(filter.field));
      const row = byKey.get(key);
      if (!row) {
        missing.push(side ? side.toLowerCase().replace(/^the /, "") : "row");
        continue;
      }
      const chain = chainOf(byKey, row);
      for (const { label: clause, filter } of checks) {
        const plain = fieldName(data, filter.field);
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
        // With Values on Reported the worker does not see a value the run derived, and refuses a study whose derived value contradicts the question.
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
            ? data.fields.filter((g) => g.entity === field.entity && g.name !== field.name && g.printedField === printedField && idsOf(at, g, includeDerived).length > 0).map((g) => runFieldNames(g.entity, [g.name])[0])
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
        const drops = filter.operator !== AnalysisFilter_Operator.In;
        if (hit === drops) {
          fails.push({ side, text: `${label} is ${labels(field, ids)}${derivedOff ? ", a value the run derived" : ""}, and the question ${drops ? "drops" : "keeps"} ${labels(field, filter.values)}.` });
        } else if (derivedOff) {
          unread.push({ side, text: `${cap(plain)} is derived from the paper rather than reported in it, and Values is set to Reported, so the app can't check it.` });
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

export const keepsText = ({ rows, ofRows, papers, ofPapers, total }: Counts, field?: string) =>
  `Keeps ${rows} of ${ofRows} rows · ${papers.length} of ${ofPapers} papers${totalText(total, field)}`;

/** The share as "98% of rows". */
export const filledText = (fill: number) => `${Math.round(fill * 100)}% of rows`;

/** Filled in under a fifth of its rows. */
export const isSparse = (fill: number | undefined) => fill !== undefined && fill < 0.2;

/** The field's values in a filter, as words: "not" comes before the values unless the operator is `In`. */
export const filterText = (data: RunData | undefined, filter: AnalysisFilter | undefined): string => {
  if (!filter) return "Not set";
  const field = data && fieldOf(data, filter.field);
  const labels = filter.values.map((id) => labelOf(data, field, id)).join(", ");
  return filter.operator === AnalysisFilter_Operator.In ? labels : `not ${labels}`;
};

/** The fields the panel offers, in groups: the required ones first, then each
 *  entity's, and last those `readable` refuses, with the reason. A filter's values are vocabulary entry ids, so only
 *  fields with a vocabulary are offered, and none a clause or filter already uses. */
export function groupsOf(
  fields: Field[],
  taken: ReadonlySet<string>,
  reads: (name: string) => boolean = () => true,
): { title: string; fields: Field[]; reason?: string }[] {
  const free = fields.filter((field) => field.vocabulary !== "" && !taken.has(field.name));
  const offered = free.filter((field) => reads(field.name));
  const usual = offered.filter((field) => field.required);
  const entities = [...new Set(offered.map((field) => field.entity))];
  return [
    { title: "Usual fields", fields: usual },
    ...entities.map((entity) => ({
      title: entity,
      fields: offered.filter((field) => field.entity === entity && !field.required),
    })),
    { title: UNREAD_TITLE, fields: free.filter((field) => !reads(field.name)), reason: UNREAD_REASON },
  ].filter((group) => group.fields.length > 0);
}

export type Clause = "outcome" | "exposure" | "comparator";

export const CLAUSES: [Clause, string, AnalysisSpec_Part][] = [
  ["outcome", "Outcome", AnalysisSpec_Part.Outcome],
  ["exposure", "Exposure", AnalysisSpec_Part.Exposure],
  ["comparator", "Comparator", AnalysisSpec_Part.Comparator],
];

/** The exposure's pair is the comparator, and the comparator's the exposure. */
const pairOf = (selection: AnalysisSelection, clause: Clause) =>
  clause === "exposure" ? selection.comparator : clause === "comparator" ? selection.exposure : undefined;

/** What a filter panel edits: a clause, a filter by its field, or a filter yet to be added. */
export type Slot = { kind: "clause"; clause: Clause } | { kind: "filter"; field: string } | { kind: "add" };

/** The part an editor is open on: a filter's slot, or the measure, the counts, the values or the tally. */
export type Chosen = Slot | { kind: "measure" | "counts" | "values" | "tally" };

export const sameChosen = (a: Chosen | undefined, b: Chosen | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && chosenKey(a) === chosenKey(b));

/** A part's identity, for keys and for finding its line. */
export const chosenKey = (chosen: Chosen): string =>
  chosen.kind === "clause" ? `clause:${chosen.clause}` : chosen.kind === "filter" ? `filter:${chosen.field}` : chosen.kind;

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

/** The filter a panel's Done writes, or undefined for no write. A field the member chose gives the working filter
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

/** `selection` with `filter` standing in the slot: a clause set, a filter replaced in place or, when the slot's field is
 *  not among them yet, appended. */
export const place = (selection: AnalysisSelection, slot: Slot, filter: AnalysisFilter): AnalysisSelection => {
  if (slot.kind === "clause") return { ...selection, [slot.clause]: filter };
  const at = slot.kind === "filter" ? selection.filters.findIndex((held) => held.field === slot.field) : -1;
  return { ...selection, filters: at < 0 ? [...selection.filters, filter] : selection.filters.map((held, i) => (i === at ? filter : held)) };
};

/** The selection a panel's close would leave: `panelChange` applied to the slot. When it writes nothing, the selection as it stands. */
export const panelSelection = (
  selection: AnalysisSelection | undefined,
  slot: Slot,
  opened: AnalysisFilter | undefined,
  working: AnalysisFilter | undefined,
): AnalysisSelection | undefined => {
  const next = selection && working && panelChange(slotFilter(selection, slot), opened, working, takenBy(selection, slot));
  return !selection || !next ? selection : place(selection, slot, next);
};

/** The selection with the slot's own filter set aside, and under counts a clause's pair too, which is an alternative to it. */
export const restOf = (selection: AnalysisSelection | undefined, slot: Slot): AnalysisSelection | undefined => {
  if (!selection) return selection;
  if (slot.kind === "clause") {
    const pair = slot.clause === "exposure" ? "comparator" : slot.clause === "comparator" ? "exposure" : undefined;
    return { ...selection, [slot.clause]: undefined, ...(selection.counts && pair && { [pair]: undefined }) };
  }
  return slot.kind === "filter" ? { ...selection, filters: selection.filters.filter((filter) => filter.field !== slot.field) } : selection;
};

/** A listed value with the rows and papers it would keep, the total of the selection's tally field there, and whether the run holds it at all. */
export type ValueKeeps = FieldValue & { held: boolean; total?: number };

/** Each of a field's listed values with the rows and papers it would keep standing in the slot under `restOf`, which
 *  `selectionKeeps` counts as it counts the panel's total. With no selection, the run's own counts. */
export const valueKeeps = (data: RunData, selection: AnalysisSelection | undefined, slot: Slot, field: Field): ValueKeeps[] => {
  const rest = restOf(selection, slot);
  return statsOf(data, field, selection?.includeDerived ?? false).values.map((value) => {
    const held = value.rows > 0;
    if (!rest) return { ...value, held };
    const kept = selectionKeeps(data, place(rest, slot, { field: field.name, operator: AnalysisFilter_Operator.In, values: [value.id], acts: [] }));
    return { ...value, rows: kept.rows, papers: kept.papers.length, held, total: kept.total };
  });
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
  [runFieldNames(field.entity, [field.name])[0], field.description, ...stats.values.map((value) => value.label)].some((text) => text.toLowerCase().includes(needle));

/** The values that keep rows, then those that keep none, each in the order given. */
export const keepersFirst = <T extends FieldValue>(values: T[]): T[] => [...values.filter((value) => value.rows > 0), ...values.filter((value) => value.rows === 0)];

/** A field's values, those keeping rows first, less those the run holds no row of that `picked` and `needle` don't call for, and how many that leaves out. */
export const valuesShown = (values: ValueKeeps[], picked: string[], needle: string): { shown: ValueKeeps[]; hidden: number } => {
  const shown = values.filter((value) => value.held || picked.includes(value.id) || (needle !== "" && value.label.toLowerCase().includes(needle)));
  return { shown: keepersFirst(shown), hidden: values.length - shown.length };
};
