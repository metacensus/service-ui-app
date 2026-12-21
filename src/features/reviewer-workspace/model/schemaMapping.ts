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

/** An entity's printed wordings, the fields that read them and the values those read, most rows first. */
export type MappingGraph = { wordings: GraphNode[]; fields: GraphNode[]; values: GraphNode[]; links: GraphLink[] };

/** A link's identity. */
export const linkId = (link: GraphLink) => `${link.from}>${link.to}`;

/** How many of a column's entries show before "+n more". */
export const COLUMN_SHOWN = 12;

const terms = (values: Value[] | undefined) => (values ?? []).flatMap((value) => (value.kind === Value_Kind.Term && value.term ? [value.term] : []));
const distinct = (texts: string[]) => [...new Set(texts.map((text) => text.trim()).filter(Boolean))];

/**
 * What an entity's readers read in the shown papers' rows. A reader's wording
 * is the printed text of its terms, or, in a row where it holds a cell but no
 * term, the text of the printed field it names. A term's value is its vocabulary entry: a
 * retired id is the entry whose reported forms, as `frame.forms` folded them,
 * hold its printed text; a request with no id is a value that waits.
 */
export function mappingGraphOf(frame: FrameRead, entityName: string, paperIds: ReadonlySet<string>): MappingGraph {
  const entity = frame.entities.find((entry) => entry.name === entityName);
  const empty: MappingGraph = { wordings: [], fields: [], values: [], links: [] };
  if (!entity) return empty;
  const names = fieldNames(frame.entities);
  const readers = entity.fields.filter((field) => field.printedField);

  const labels = new Map<string, string>();
  // A printed text's entries: a retired id's term was folded, by `reportedFormsOf`, into the entry whose forms hold its printed text.
  const held = new Map<string, Set<string>>();
  for (const group of frame.groups ?? [])
    for (const label of group.labels) {
      labels.set(`${label.vocabulary}:${label.id}`, label.label);
      for (const form of frame.forms?.get(`${label.vocabulary}:${label.id}`) ?? []) {
        const at = `${label.vocabulary}\0${form.printed}`;
        held.set(at, new Set([...(held.get(at) ?? []), label.id]));
      }
    }
  const valueOf = (term: { vocabulary: string; id: string; printed: string }) => {
    if (!term.id) return { key: `v:${term.vocabulary}:?${term.printed}`, name: term.printed, waiting: true };
    const label = labels.get(`${term.vocabulary}:${term.id}`);
    if (label !== undefined) return { key: `v:${term.vocabulary}:${term.id}`, name: label, waiting: false };
    const entries = held.get(`${term.vocabulary}\0${term.printed}`);
    const id = entries?.size === 1 ? [...entries][0]! : term.id;
    return { key: `v:${term.vocabulary}:${id}`, name: labels.get(`${term.vocabulary}:${id}`) ?? (term.printed || term.id), waiting: false };
  };

  const nodes = new Map<string, GraphNode>();
  const links = new Map<string, GraphLink>();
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
      const here = { nodes: new Set<string>(), links: new Set<string>() };
      const readBy = new Map<string, number>();
      const link = (from: string, to: string) => {
        const id = `${from}>${to}`;
        if (here.links.has(id)) return;
        here.links.add(id);
        const found = links.get(id) ?? { from, to, rows: 0 };
        found.rows += 1;
        links.set(id, found);
      };
      for (const field of readers) {
        // A row without the reader's cell is one it did not attempt.
        if (!cells.has(field.name)) continue;
        const read = terms(cells.get(field.name));
        const printed = distinct(read.map((term) => term.printed));
        const wordings = printed.length > 0 ? printed : distinct((cells.get(field.printedField) ?? []).flatMap((value) => (value.kind === Value_Kind.Text ? [value.text] : [])));
        if (wordings.length === 0 && read.length === 0) continue;
        const fieldKey = `f:${field.name}`;
        here.nodes.add(fieldKey);
        for (const wording of wordings) {
          const key = `w:${wording}`;
          const found = node(key, "wording", wording);
          if (!found.printed.includes(field.printedField)) found.printed.push(field.printedField);
          here.nodes.add(key);
          readBy.set(key, (readBy.get(key) ?? 0) + 1);
          link(key, fieldKey);
        }
        for (const term of read) {
          const value = valueOf(term);
          node(value.key, "value", value.name, value.waiting);
          here.nodes.add(value.key);
          link(fieldKey, value.key);
        }
      }
      for (const key of here.nodes) nodes.get(key)!.rows += 1;
      for (const [key, count] of readBy) nodes.get(key)!.shared = Math.max(nodes.get(key)!.shared, count);
    }
  }

  const order = new Map(entity.fields.map((field, i) => [field.name, i]));
  const byRows = (a: GraphNode, b: GraphNode) => b.rows - a.rows || a.name.localeCompare(b.name);
  const column = (kind: GraphKind) => [...nodes.values()].filter((entry) => entry.kind === kind).sort(byRows);
  const fieldsInOrder = column("field").sort((a, b) => b.rows - a.rows || order.get(a.key.slice(2))! - order.get(b.key.slice(2))!);
  const wordings = column("wording").map((entry) => ({ ...entry, printed: [...entry.printed].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)) }));
  return { wordings, fields: fieldsInOrder, values: column("value"), links: [...links.values()] };
}

/** What a highlight lights: the boxes and the lines of one item's path. */
export type Trace = { nodes: ReadonlySet<string>; links: ReadonlySet<string> };

/**
 * The path through an item of the list or the graph: a field's wordings and
 * values, a wording's fields and what they read, a value's fields and their
 * wordings, a printed field's wordings and theirs. Undefined where the graph
 * holds no such item.
 */
export function traceOf(graph: MappingGraph, key: string): Trace | undefined {
  const start = key.startsWith("p:") ? graph.wordings.filter((entry) => entry.printed.includes(key.slice(2))).map((entry) => entry.key) : graph.wordings.concat(graph.fields, graph.values).some((entry) => entry.key === key) ? [key] : [];
  if (start.length === 0) return undefined;
  const reach = (from: string[], forward: boolean) => {
    const seen = new Set(from);
    for (let frontier = from; frontier.length > 0; ) {
      frontier = graph.links.flatMap((link) => {
        const [near, far] = forward ? [link.from, link.to] : [link.to, link.from];
        if (!frontier.includes(near) || seen.has(far)) return [];
        seen.add(far);
        return [far];
      });
    }
    return seen;
  };
  const nodes = new Set<string>();
  for (const one of start) {
    const kind = one.slice(0, 2);
    // A field reaches one step each way; a wording reaches on to values, and a value back to wordings.
    const sets = kind === "f:" ? [stepOf(graph, one, true), stepOf(graph, one, false)] : [reach([one], kind === "w:")];
    for (const set of sets) for (const entry of set) nodes.add(entry);
    nodes.add(one);
  }
  return { nodes, links: new Set(graph.links.filter((link) => nodes.has(link.from) && nodes.has(link.to)).map(linkId)) };
}

const stepOf = (graph: MappingGraph, key: string, forward: boolean) =>
  new Set(graph.links.flatMap((link) => (forward ? (link.from === key ? [link.to] : []) : link.to === key ? [link.from] : [])));
