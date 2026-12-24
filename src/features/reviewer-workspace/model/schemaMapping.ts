import { Value_Kind, type Value } from "@metacensus/library-api";

import type { FrameRead } from "../data/api-schema";
import { cellKey, fieldNames } from "./fieldNames";

/** One line of an entity's mapping list: a field, or a field's printed wording. */
export type MappingEntry = {
  /** Identifies the line among its entity's: the field's own name. */
  key: string;
  /** The name `fieldNames` gives. */
  name: string;
  kind: "field" | "wording";
};

/** A field holding printed wording, with the fields that read it. */
export type PrintedEntry = MappingEntry & { readers: MappingEntry[] };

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
  const names = fieldNames(frame.entities);
  const entry = (name: string, kind: MappingEntry["kind"]): MappingEntry => ({ key: name, name: names.get(cellKey(entityName, name)) ?? name, kind });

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
};

/** A line: a field read from a wording, or a value a field read, in `rows` rows. */
export type GraphLink = { from: string; to: string; rows: number };

/** One field's reading of one wording into one value in a row; either end is absent where the row holds none. */
export type GraphRead = { wording?: string; field: string; value?: string };

/** An entity's printed wordings, the fields that read them and the values those read, most rows first, with each reading the rows held. */
export type MappingGraph = { wordings: GraphNode[]; fields: GraphNode[]; values: GraphNode[]; links: GraphLink[]; reads: GraphRead[] };

const linkKey = (from: string, to: string) => `${from}>${to}`;
export const linkId = (link: GraphLink) => linkKey(link.from, link.to);
const readId = (read: GraphRead) => `${read.wording ?? ""}|${read.field}|${read.value ?? ""}`;

/** How many of a column's entries show before "+n more". */
export const COLUMN_SHOWN = 12;

const terms = (values: Value[] | undefined) => (values ?? []).flatMap((value) => (value.kind === Value_Kind.Term && value.term ? [value.term] : []));
const distinct = (texts: string[]) => [...new Set(texts.map((text) => text.trim()).filter(Boolean))];

/**
 * What an entity's readers read in the shown papers' rows. A term's wording is
 * its printed text, or, where it prints none, the text of the printed field its
 * reader names. A term's value is its vocabulary entry, a retired id resolved
 * by `frame.currentId`; one with no replacement is a box of its own, and a
 * request with no id is a value that waits. Each term pairs its own wording
 * with its own value, so a path follows what was read and nothing else.
 */
export function mappingGraphOf(frame: FrameRead, entityName: string, paperIds: ReadonlySet<string>): MappingGraph {
  const entity = frame.entities.find((entry) => entry.name === entityName);
  const empty: MappingGraph = { wordings: [], fields: [], values: [], links: [], reads: [] };
  if (!entity) return empty;
  const names = fieldNames(frame.entities);
  const readers = entity.fields.filter((field) => field.printedField);

  const labels = new Map<string, string>();
  for (const group of frame.groups ?? []) for (const label of group.labels) labels.set(`${label.vocabulary}:${label.id}`, label.label);
  const valueOf = (term: { vocabulary: string; id: string; printed: string }) => {
    if (!term.id) return { key: `v:${term.vocabulary}:?${term.printed}`, name: term.printed, waiting: true };
    const id = frame.currentId(term.vocabulary, term.id);
    const label = labels.get(`${term.vocabulary}:${id}`);
    return { key: `v:${term.vocabulary}:${id}`, name: label ?? (term.printed || term.id), waiting: false };
  };

  const nodes = new Map<string, GraphNode>();
  const links = new Map<string, GraphLink>();
  const reads = new Map<string, GraphRead>();
  const node = (key: string, kind: GraphKind, name: string, waiting = false) => {
    let found = nodes.get(key);
    if (!found) nodes.set(key, (found = { key, kind, name, rows: 0, waiting, shared: 0, printed: [] }));
    return found;
  };
  for (const field of readers) node(`f:${field.name}`, "field", names.get(cellKey(entityName, field.name)) ?? field.name);

  for (const result of frame.results ?? []) {
    if (!paperIds.has(result.paperId)) continue;
    for (const row of result.rows) {
      if (row.entity !== entityName) continue;
      const cells = new Map(row.cells.map((cell) => [cell.field, cell.values]));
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
        for (const term of held) {
          const value = valueOf(term);
          node(value.key, "value", value.name, value.waiting);
          const own = term.printed.trim();
          for (const text of own ? [own] : stated.length > 0 ? stated : [undefined]) add(text, value.key);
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
  return { wordings, fields: fieldsInOrder, values: column("value"), links: [...links.values()], reads: [...reads.values()] };
}

/** What a highlight lights: the boxes and the lines of one item's path. */
export type Trace = { nodes: ReadonlySet<string>; links: ReadonlySet<string> };

/**
 * The path through an item of the list or the graph: exactly the readings that
 * hold it. A printed field holds its wordings. Undefined where the graph holds
 * no such item.
 */
export function traceOf(graph: MappingGraph, key: string): Trace | undefined {
  const printed = key.startsWith("p:") ? new Set(graph.wordings.filter((entry) => entry.printed.includes(key.slice(2))).map((entry) => entry.key)) : undefined;
  const held = graph.reads.filter((read) => (printed ? read.wording !== undefined && printed.has(read.wording) : read.wording === key || read.field === key || read.value === key));
  if (held.length === 0) return undefined;
  const nodes = new Set<string>();
  const links = new Set<string>();
  for (const read of held) {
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

/** One column's view of its items: a search, and whether "+n more" and the foot of fields with no rows are open. */
export type ColumnView = { query: string; open: boolean; empty: boolean };

/** A row of a column: an item's box, or a toggle holding items back. */
export type Slot = { node: GraphNode } | { toggle: "more" | "empty"; keys: string[]; open: boolean };

/** A line between two slots; a toggle's slot stands for the items it holds back. */
export type PlacedLine = {
  /** The link's id, or, where a toggle stands for an end, the ends with the toggle's `more:<kind>` key. */
  id: string;
  /** The graph keys of its ends, a toggle's as `more:<kind>`. */
  ends: [string, string];
  from: { kind: GraphKind; slot: number };
  to: { kind: GraphKind; slot: number };
  /** The ids of the links it stands for. */
  links: string[];
  /** The items a toggle's end stands for. */
  hidden: number;
  rows: number;
};

export const moreKey = (kind: GraphKind) => `more:${kind}`;

/**
 * Where each column's items sit and which lines join them. A column holds,
 * from the top, its first `COLUMN_SHOWN` items with rows that match its query;
 * "+n more", with the rest below it once open; and the foot of items with no
 * rows, with those below it once open. A link whose end "+n more" holds back is
 * drawn to that toggle, and links sharing both ends merge into one line. An end
 * the query hides drops the line.
 */
export function layoutOf(graph: MappingGraph, views: Record<GraphKind, ColumnView>): { slots: Record<GraphKind, Slot[]>; lines: PlacedLine[] } {
  const all: Record<GraphKind, GraphNode[]> = { wording: graph.wordings, field: graph.fields, value: graph.values };
  const slots: Record<GraphKind, Slot[]> = { wording: [], field: [], value: [] };
  const where = new Map<string, { kind: GraphKind; slot: number; hidden: boolean }>();
  for (const kind of Object.keys(all) as GraphKind[]) {
    const view = views[kind];
    const query = view.query.trim().toLowerCase();
    const matches = all[kind].filter((node) => node.name.toLowerCase().includes(query));
    const read = matches.filter((node) => node.rows > 0);
    const unread = matches.filter((node) => node.rows === 0);
    const column = slots[kind];
    const place = (node: GraphNode, hidden = false) => {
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
  for (const link of graph.links) {
    const from = where.get(link.from);
    const to = where.get(link.to);
    if (!from || !to) continue;
    const ends: [string, string] = [from.hidden ? moreKey(from.kind) : link.from, to.hidden ? moreKey(to.kind) : link.to];
    const id = linkKey(...ends);
    const found = lines.get(id) ?? { id, ends, from: { kind: from.kind, slot: from.slot }, to: { kind: to.kind, slot: to.slot }, links: [], hidden: 0, rows: 0 };
    found.links.push(linkId(link));
    found.rows += link.rows;
    lines.set(id, found);
    const cut = held.get(id) ?? new Set<string>();
    if (from.hidden) cut.add(link.from);
    if (to.hidden) cut.add(link.to);
    held.set(id, cut);
  }
  for (const line of lines.values()) line.hidden = held.get(line.id)!.size;
  return { slots, lines: [...lines.values()] };
}
