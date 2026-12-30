import { Value_Kind, type Value, type Vocabulary } from "@metacensus/library-api";
import { runFieldNames, runTerms } from "@metacensus/library-ui";

import type { FrameRead } from "../data/api-schema";

/** One line of an entity's mapping list: a field, or a field's printed wording. */
export type MappingEntry = {
  /** Identifies the line among its entity's: the field's own name. */
  key: string;
  /** The name `runFieldNames` gives. */
  name: string;
  kind: "field" | "wording";
};

/** A field holding printed wording, with the fields that read it. */
type PrintedEntry = MappingEntry & { readers: MappingEntry[] };

export type Mapping = {
  /** Fields some field names as its `printed_field`, each with its readers, in the entity's order. */
  printed: PrintedEntry[];
  /** Fields with no printed field, other than the printed fields and the unread wording. */
  unprinted: MappingEntry[];
  /** Wording the paper printed that no field reads: stated string fields with no vocabulary, named by no `printed_field`. */
  unread: MappingEntry[];
};

/**
 * An entity's fields grouped by where their wording comes from. A field's
 * `printed_field` names the field holding the label as the paper printed it,
 * so a printed field is one some field of the entity names. A `printed_field`
 * naming no field of the entity still heads a group, drawn from its name.
 */
export function mappingOf(frame: FrameRead, entityName: string): Mapping {
  const entity = frame.entities.find((entry) => entry.name === entityName);
  const empty: Mapping = { printed: [], unprinted: [], unread: [] };
  if (!entity) return empty;
  const entry = (name: string, kind: MappingEntry["kind"]): MappingEntry => ({ key: name, name: runFieldNames(entityName, [name])[0], kind });

  const readers = new Map<string, MappingEntry[]>();
  for (const field of entity.fields)
    if (field.printedField) readers.set(field.printedField, [...(readers.get(field.printedField) ?? []), entry(field.name, "field")]);

  // A stated field of another type, or with a vocabulary, holds a value and is no wording.
  const isWording = (field: { mode: string; type: string; vocabulary: string }) => field.mode === "stated" && field.type === "string" && !field.vocabulary;
  const held = new Set(entity.fields.map((field) => field.name));
  const printedNames = [...entity.fields.map((field) => field.name).filter((name) => readers.has(name)), ...[...readers.keys()].filter((name) => !held.has(name))];
  // A field neither naming a printed field nor named by one is a stated wording, or holds a value.
  const unrelated = entity.fields.filter((field) => !field.printedField && !readers.has(field.name));
  return {
    printed: printedNames.map((name) => ({ ...entry(name, "wording"), readers: readers.get(name)! })),
    unprinted: unrelated.filter((field) => !isWording(field)).map((field) => entry(field.name, "field")),
    unread: unrelated.filter(isWording).map((field) => entry(field.name, "wording")),
  };
}

export type GraphKind = "wording" | "field" | "value";

/** The columns, left to right. */
export const GRAPH_KINDS: readonly GraphKind[] = ["wording", "field", "value"];

/** One box of the graph. */
export type GraphNode = {
  /** Identifies it among the graph's boxes: `w:` and the wording, `f:` and the field's name, `v:` and the vocabulary entry. */
  key: string;
  kind: GraphKind;
  name: string;
  /** The rows, over the shown papers, in which it was read. */
  rows: number;
  /** A value a request names that no vocabulary holds yet. */
  waiting: boolean;
  /** The most fields that read it in one row. */
  shared: number;
  /** For a wording, the printed fields it was read from, in the entity's order. */
  printed: string[];
  /** As `VocabularyEntry.scope`, of the entry a value reads as; empty for none, and on every other box. */
  scope: string;
  /** As `VocabularyEntry.excludes`, of the entry a value reads as; empty for none, and on every other box. */
  excludes: string;
};

/** A line: a field read from a wording, or a value a field read, in `rows` rows. */
type GraphLink = { from: string; to: string; rows: number };

/** One field's reading of one wording into one value in a row; either end is absent where the row holds none. */
type GraphRead = { wording?: string; field: string; value?: string };

/**
 * A field whose value no reading made, as its `mode` says: "stated", copied as
 * printed, or "computed", made by a rule. `rule` says a computed field's rule
 * where `computed` names it, as the attribute and the field it is read from;
 * empty otherwise. Its node is a field's, `rows` counting the rows holding a value.
 */
export type GraphBand = { node: GraphNode; mode: "stated" | "computed"; rule: string };

/**
 * An entity's printed wordings, the fields that read them and the values those
 * read, most rows first, with each reading the rows held; and its bands, the
 * fields copied or computed, most rows first.
 */
export type MappingGraph = { wordings: GraphNode[]; fields: GraphNode[]; values: GraphNode[]; links: GraphLink[]; reads: GraphRead[]; bands: GraphBand[] };

/** Each column's boxes. */
export const itemsOf = (graph: MappingGraph): Record<GraphKind, GraphNode[]> => ({ wording: graph.wordings, field: graph.fields, value: graph.values });

const linkKey = (from: string, to: string) => `${from}>${to}`;
const linkId = (link: GraphLink) => linkKey(link.from, link.to);
const readId = (read: GraphRead) => `${read.wording ?? ""}|${read.field}|${read.value ?? ""}`;
/** The band whose field is `key`, or, as the list names wording, `p:` and its name. */
const bandOf = (graph: MappingGraph, key: string) => graph.bands.find((band) => band.node.key === key || `p:${band.node.key.slice(2)}` === key);

/** How many of a column's entries show before "+n more". */
export const COLUMN_SHOWN = 12;

const terms = (values: Value[] | undefined) => (values ?? []).flatMap((value) => (value.kind === Value_Kind.Term && value.term ? [{ value, term: value.term }] : []));
const distinct = (texts: string[]) => [...new Set(texts.map((text) => text.trim()).filter(Boolean))];

/** The run a graph's values read through: its vocabularies, left out where they were not read, and its engine's version. */
export type MappingRun = { vocabularies?: readonly Vocabulary[]; engineVersion?: string };

/**
 * What an entity's readers read in the shown papers' rows. A term's wording is
 * its printed text, or, where it prints none, the text of the printed field its
 * reader names. A term's value is its vocabulary entry, as `runTerms` reads the
 * run's vocabularies, a retired id folded onto the entry that replaced it, and
 * named by the entry's label; one with no live entry is a box of its own, named
 * by its printed text, and a request with no id is a value that waits. Each
 * term pairs its own wording with its own value, so a path follows what was
 * read and nothing else. A field that names no printed field and is named by
 * none, whose `mode` is "stated" or "computed", or whose `computed` is set, is a band.
 */
export function mappingGraphOf(frame: FrameRead, entityName: string, paperIds: ReadonlySet<string>, run: MappingRun): MappingGraph {
  const entity = frame.entities.find((entry) => entry.name === entityName);
  const empty: MappingGraph = { wordings: [], fields: [], values: [], links: [], reads: [], bands: [] };
  if (!entity) return empty;
  const readers = entity.fields.filter((field) => field.printedField);
  const named = new Set(readers.map((field) => field.printedField));
  const nameOf = (name: string) => runFieldNames(entityName, [name])[0];
  const banded = entity.fields.flatMap((field): GraphBand[] => {
    if (field.printedField || named.has(field.name)) return [];
    const mode = field.computed !== undefined || field.mode === "computed" ? "computed" : field.mode === "stated" ? "stated" : undefined;
    if (!mode) return [];
    const rule = field.computed ? `${field.computed.via} of ${nameOf(field.computed.fromField)}` : "";
    return [{ node: { key: `f:${field.name}`, kind: "field", name: nameOf(field.name), rows: 0, waiting: false, shared: 0, printed: [], scope: "", excludes: "" }, mode, rule }];
  });

  const words = runTerms(run);
  const entries = new Map((run.vocabularies ?? []).flatMap((vocabulary) => vocabulary.entries.map((entry) => [`${vocabulary.name}:${entry.id}`, entry] as const)));
  const valueOf = (value: Value, term: { vocabulary: string; id: string; printed: string }) => {
    const name = words.value(value);
    const settled = words.entry(term.vocabulary, term.id);
    if (settled.status === "pending") return { key: `v:${term.vocabulary}:?${term.printed}`, name, about: { waiting: true, scope: "", excludes: "" } };
    if (settled.status !== "listed") return { key: `v:${term.vocabulary}:${term.id}`, name, about: { waiting: false, scope: "", excludes: "" } };
    const entry = entries.get(`${term.vocabulary}:${settled.id}`);
    return { key: `v:${term.vocabulary}:${settled.id}`, name, about: { waiting: false, scope: entry?.scope ?? "", excludes: entry?.excludes ?? "" } };
  };

  const nodes = new Map<string, GraphNode>();
  const links = new Map<string, GraphLink>();
  const reads = new Map<string, GraphRead>();
  const node = (key: string, kind: GraphKind, name: string, about: Pick<GraphNode, "waiting" | "scope" | "excludes"> = { waiting: false, scope: "", excludes: "" }) => {
    let found = nodes.get(key);
    if (!found) nodes.set(key, (found = { key, kind, name, rows: 0, shared: 0, printed: [], ...about }));
    return found;
  };
  for (const field of readers) node(`f:${field.name}`, "field", runFieldNames(entityName, [field.name])[0]);

  for (const result of frame.results ?? []) {
    if (!paperIds.has(result.paperId)) continue;
    for (const row of result.rows) {
      if (row.entity !== entityName) continue;
      const cells = new Map(row.cells.map((cell) => [cell.field, cell.values]));
      for (const band of banded) if ((cells.get(band.node.key.slice(2)) ?? []).some((value) => value.kind !== Value_Kind.Missing)) band.node.rows += 1;
      const here = new Map<string, GraphRead>();
      for (const field of readers) {
        // A row without the reader's cell is one it did not attempt.
        if (!cells.has(field.name)) continue;
        const fieldKey = `f:${field.name}`;
        const stated = distinct((cells.get(field.printedField) ?? []).flatMap((value) => (value.kind === Value_Kind.Text ? [value.text] : [])));
        const held = terms(cells.get(field.name));
        const add = (wording: string | undefined, value: string | undefined) => {
          const read = { wording: wording === undefined ? undefined : `w:${wording}`, field: fieldKey, value };
          here.set(readId(read), read);
        };
        for (const { value, term } of held) {
          const box = valueOf(value, term);
          node(box.key, "value", box.name, box.about);
          const own = term.printed.trim();
          for (const text of own ? [own] : stated.length > 0 ? stated : [undefined]) add(text, box.key);
        }
        if (held.length === 0) for (const text of stated) add(text, undefined);
      }
      const inRow = { nodes: new Set<string>(), links: new Map<string, GraphLink>() };
      const readBy = new Map<string, Set<string>>();
      for (const read of here.values()) {
        inRow.nodes.add(read.field);
        if (read.wording) {
          node(read.wording, "wording", read.wording.slice(2));
          const printed = nodes.get(read.wording)!.printed;
          const source = readers.find((field) => `f:${field.name}` === read.field)!.printedField;
          if (!printed.includes(source)) printed.push(source);
          inRow.nodes.add(read.wording);
          readBy.set(read.wording, (readBy.get(read.wording) ?? new Set()).add(read.field));
          inRow.links.set(linkKey(read.wording, read.field), { from: read.wording, to: read.field, rows: 0 });
        }
        if (read.value) {
          inRow.nodes.add(read.value);
          inRow.links.set(linkKey(read.field, read.value), { from: read.field, to: read.value, rows: 0 });
        }
        if (!reads.has(readId(read))) reads.set(readId(read), read);
      }
      for (const key of inRow.nodes) nodes.get(key)!.rows += 1;
      for (const [id, { from, to }] of inRow.links) {
        const found = links.get(id) ?? { from, to, rows: 0 };
        found.rows += 1;
        links.set(id, found);
      }
      for (const [key, fields] of readBy) nodes.get(key)!.shared = Math.max(nodes.get(key)!.shared, fields.size);
    }
  }

  const order = new Map(entity.fields.map((field, i) => [field.name, i]));
  const byRows = (a: GraphNode, b: GraphNode) => b.rows - a.rows || a.name.localeCompare(b.name);
  const column = (kind: GraphKind) => [...nodes.values()].filter((entry) => entry.kind === kind).sort(byRows);
  const fieldsInOrder = column("field").sort((a, b) => b.rows - a.rows || order.get(a.key.slice(2))! - order.get(b.key.slice(2))!);
  const wordings = column("wording").map((entry) => ({ ...entry, printed: [...entry.printed].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)) }));
  const bands = [...banded].sort((a, b) => b.node.rows - a.node.rows || order.get(a.node.key.slice(2))! - order.get(b.node.key.slice(2))!);
  return { wordings, fields: fieldsInOrder, values: column("value"), links: [...links.values()], reads: [...reads.values()], bands };
}

/** What a highlight lights: the boxes and the lines of one item's path. */
export type Trace = { nodes: ReadonlySet<string>; links: ReadonlySet<string> };

/** The boxes and lines the readings hold. */
function pathOf(reads: GraphRead[]): Trace {
  const nodes = new Set<string>();
  const links = new Set<string>();
  for (const read of reads) {
    nodes.add(read.field);
    if (read.wording) {
      nodes.add(read.wording);
      links.add(linkKey(read.wording, read.field));
    }
    if (read.value) {
      nodes.add(read.value);
      links.add(linkKey(read.field, read.value));
    }
  }
  return { nodes, links };
}

/**
 * The path through an item of the list or the graph: exactly the readings that
 * hold it. A printed field holds its wordings, and a band its field alone.
 * Undefined where the graph holds no such item.
 */
export function traceOf(graph: MappingGraph, key: string): Trace | undefined {
  const band = bandOf(graph, key);
  if (band) return { nodes: new Set([band.node.key]), links: new Set() };
  const printed = key.startsWith("p:") ? new Set(graph.wordings.filter((entry) => entry.printed.includes(key.slice(2))).map((entry) => entry.key)) : undefined;
  const held = graph.reads.filter((read) => (printed ? read.wording !== undefined && printed.has(read.wording) : read.wording === key || read.field === key || read.value === key));
  return held.length === 0 ? undefined : pathOf(held);
}

/** The lines a path holds, a wording's before a value's, each most rows first. */
export function linksOf(graph: MappingGraph, trace: Trace): GraphLink[] {
  const wordings = new Set(graph.wordings.map((entry) => entry.key));
  const gap = (link: GraphLink) => (wordings.has(link.from) ? 0 : 1);
  return graph.links.filter((link) => trace.links.has(linkId(link))).sort((a, b) => gap(a) - gap(b) || b.rows - a.rows);
}

/** How a column's items run: by rows, most or fewest first, or, in Printed and Value, under the Field column's order. */
export type ColumnOrder = "most" | "fewest" | "fields";

/** One column's view of its items: a search, its order, and whether "+n more" and the foot of items with no rows are open. */
export type ColumnView = { query: string; order: ColumnOrder; open: boolean; empty: boolean };

/** Every column searched for nothing, in most rows first, with nothing opened. */
export const emptyViews = (): Record<GraphKind, ColumnView> => ({
  wording: { query: "", order: "most", open: false, empty: false },
  field: { query: "", order: "most", open: false, empty: false },
  value: { query: "", order: "most", open: false, empty: false },
});

/**
 * What the searches keep: the boxes and lines of the readings whose end in
 * every searched column matches, a reading with no end there failing the
 * search. Where one column is searched, its matches that no reading holds, the
 * items with no rows, stay too. Undefined where no column holds a query.
 */
export function keptOf(graph: MappingGraph, views: Record<GraphKind, ColumnView>): Trace | undefined {
  const items = itemsOf(graph);
  const searches = GRAPH_KINDS.flatMap((kind) => {
    const query = views[kind].query.trim().toLowerCase();
    return query ? [{ kind, query }] : [];
  });
  if (searches.length === 0) return undefined;
  const matches = (node: GraphNode, query: string) => node.name.toLowerCase().includes(query);
  const named = new Map(GRAPH_KINDS.flatMap((kind) => items[kind].map((node) => [node.key, node] as const)));
  const kept = pathOf(graph.reads.filter((read) => searches.every(({ kind, query }) => read[kind] !== undefined && matches(named.get(read[kind]!)!, query))));
  const nodes = new Set(kept.nodes);
  if (searches.length === 1) for (const node of items[searches[0]!.kind]) if (node.rows === 0 && matches(node, searches[0]!.query)) nodes.add(node.key);
  return { nodes, links: kept.links };
}

/** A row of a column: an item's box, or a toggle holding items back. */
export type Slot = { node: GraphNode } | { toggle: "more" | "empty"; keys: string[]; open: boolean };

/** A line between two slots; a toggle's slot stands for the items it holds back. */
export type PlacedLine = {
  /** The graph keys of its ends, a toggle's as `moreKey`. */
  ends: [string, string];
  from: { kind: GraphKind; slot: number };
  to: { kind: GraphKind; slot: number };
  /** The ids of the links it stands for. */
  links: string[];
  /** The items a toggle's end stands for. */
  hidden: number;
  rows: number;
};

const MORE = "more:";
/** The key a toggle's end of a placed line carries. */
const moreKey = (kind: GraphKind) => `${MORE}${kind}`;
/** Whether a placed line's end is a toggle. */
export const isMore = (end: string) => end.startsWith(MORE);
/** A placed line's id: its ends. */
export const lineId = (line: PlacedLine) => linkKey(...line.ends);

const byOrder = (nodes: GraphNode[], order: ColumnOrder) => (order === "fewest" ? [...nodes].sort((a, b) => a.rows - b.rows) : nodes);

/**
 * Printed's or Value's items under the Field column's order. Each item sits
 * under its primary field: the field it shares the line of most rows with, the
 * higher one on a tie. Under one field, items run by that line's rows, then as
 * they came; an item with no line to a field comes last.
 */
function underFields(kind: GraphKind, nodes: GraphNode[], links: GraphLink[], fields: GraphNode[]): GraphNode[] {
  const at = new Map(fields.map((field, i) => [field.key, i]));
  const primary = new Map<string, { at: number; rows: number }>();
  for (const link of links) {
    const [item, field] = kind === "wording" ? [link.from, link.to] : [link.to, link.from];
    const place = at.get(field);
    const best = primary.get(item);
    if (place !== undefined && (!best || link.rows > best.rows || (link.rows === best.rows && place < best.at))) primary.set(item, { at: place, rows: link.rows });
  }
  const came = new Map(nodes.map((node, i) => [node.key, i]));
  const placed = (node: GraphNode) => primary.get(node.key);
  return [...nodes].sort((a, b) => {
    const [pa, pb] = [placed(a), placed(b)];
    if (!pa || !pb) return Number(!pa) - Number(!pb) || came.get(a.key)! - came.get(b.key)!;
    return pa.at - pb.at || pb.rows - pa.rows || came.get(a.key)! - came.get(b.key)!;
  });
}

/**
 * Where each column's items sit and which lines join them. The searches keep
 * what `keptOf` keeps; the Field column takes its order, and Printed and Value
 * theirs against it. The Field column's items are its fields, then its bands,
 * which draw below the columns. A column holds, from the top, its first `COLUMN_SHOWN`
 * items with rows; "+n more", with the rest below it once open; and the foot of
 * items with no rows, with those below it once open. A link whose end "+n more"
 * holds back is drawn to that toggle, and links sharing both ends merge into one
 * line. Bands are kept by the Field column's search and by none in another
 * column, which they have no end in; `bands` is those the column shows, in
 * its order. `kept` counts each column's items after the searches, the Field
 * column's bands among them.
 */
export function layoutOf(
  graph: MappingGraph,
  views: Record<GraphKind, ColumnView>
): { slots: Record<GraphKind, Slot[]>; lines: PlacedLine[]; kept: Record<GraphKind, number>; bands: GraphBand[] } {
  const all = itemsOf(graph);
  const keep = keptOf(graph, views);
  const links = keep ? graph.links.filter((link) => keep.links.has(linkId(link))) : graph.links;
  const shown = (kind: GraphKind) => all[kind].filter((node) => !keep || keep.nodes.has(node.key));
  const fields = byOrder(shown("field"), views.field.order);
  const query = (kind: GraphKind) => views[kind].query.trim().toLowerCase();
  const matched = query("wording") || query("value") ? [] : graph.bands.filter((band) => band.node.name.toLowerCase().includes(query("field")));
  const bandNodes = byOrder(matched.map((band) => band.node), views.field.order);
  const bandAt = new Map(matched.map((band) => [band.node.key, band]));
  const columns: Record<GraphKind, GraphNode[]> = {
    wording: views.wording.order === "fields" ? underFields("wording", shown("wording"), links, fields) : byOrder(shown("wording"), views.wording.order),
    field: [...fields, ...bandNodes],
    value: views.value.order === "fields" ? underFields("value", shown("value"), links, fields) : byOrder(shown("value"), views.value.order),
  };
  const slots: Record<GraphKind, Slot[]> = { wording: [], field: [], value: [] };
  const kept: Record<GraphKind, number> = { wording: columns.wording.length, field: columns.field.length, value: columns.value.length };
  const bands: GraphBand[] = [];
  const where = new Map<string, { kind: GraphKind; slot: number; hidden: boolean }>();
  for (const kind of GRAPH_KINDS) {
    const view = views[kind];
    const read = columns[kind].filter((node) => node.rows > 0);
    const unread = columns[kind].filter((node) => node.rows === 0);
    const column = slots[kind];
    const place = (node: GraphNode, hidden = false) => {
      const band = bandAt.get(node.key);
      if (band) {
        bands.push(band);
        return;
      }
      where.set(node.key, { kind, slot: column.length, hidden });
      column.push({ node });
    };
    read.slice(0, COLUMN_SHOWN).forEach((node) => place(node));
    const rest = read.slice(COLUMN_SHOWN);
    if (rest.length > 0) {
      const toggle = column.length;
      column.push({ toggle: "more", keys: rest.map((node) => node.key), open: view.open });
      if (view.open) rest.forEach((node) => place(node));
      else for (const node of rest) where.set(node.key, { kind, slot: toggle, hidden: true });
    }
    if (unread.length > 0) {
      column.push({ toggle: "empty", keys: unread.map((node) => node.key), open: view.empty });
      if (view.empty) unread.forEach((node) => place(node));
    }
  }

  const lines = new Map<string, PlacedLine>();
  // A merged end stands for the distinct items its links hold back.
  const held = new Map<string, Set<string>>();
  for (const link of links) {
    const from = where.get(link.from);
    const to = where.get(link.to);
    if (!from || !to) continue;
    const ends: [string, string] = [from.hidden ? moreKey(from.kind) : link.from, to.hidden ? moreKey(to.kind) : link.to];
    const id = linkKey(...ends);
    const found = lines.get(id) ?? { ends, from: { kind: from.kind, slot: from.slot }, to: { kind: to.kind, slot: to.slot }, links: [], hidden: 0, rows: 0 };
    found.links.push(linkId(link));
    found.rows += link.rows;
    lines.set(id, found);
    const cut = held.get(id) ?? new Set<string>();
    if (from.hidden) cut.add(link.from);
    if (to.hidden) cut.add(link.to);
    held.set(id, cut);
  }
  for (const [id, line] of lines) line.hidden = held.get(id)!.size;
  return { slots, lines: [...lines.values()], kept, bands };
}
