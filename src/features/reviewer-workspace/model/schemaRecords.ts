import type { FrameRead } from "../data/api-schema";
import { columnsOf, type Column } from "./schemaColumns";
import { STRIP_WIDTH, tickWidthOf } from "./strip";

/** One table of a frame's record tree: an entity, with the tables whose rows belong to its rows. */
export type RecordTable = {
  /** The entity's name, which identifies it. */
  name: string;
  title: string;
  /** The parent table's name; undefined for a root. */
  parent: string | undefined;
  /** The child tables' names, in the frame's order. */
  children: string[];
  /** The rows of this entity over the shown papers' results. */
  rows: number;
  /** The entity's columns, each with whether the shown papers filled it. */
  columns: Column[];
  /** The width in px of each tick of the card's strip, the same in every table of the frame. */
  tickWidth: number;
};

export type RecordTree = {
  tables: Map<string, RecordTable>;
  /** The root tables' names, in the frame's order. */
  roots: string[];
};

/**
 * A frame's tables as a record tree. Each table's parent and order come from
 * the frame's groups, which place an entity in a parent cycle as a root. Its
 * row count is the rows of its entity among the frame's results read so far
 * that belong to the shown papers, `paperIds`, and its columns are filled
 * over the same rows.
 */
export function recordTreeOf(frame: FrameRead, paperIds: ReadonlySet<string>): RecordTree {
  const { groups, results, entities } = frame;
  const columns = columnsOf(entities, results, paperIds);
  const tickWidth = tickWidthOf(Math.max(0, ...[...columns.values()].map((list) => list.length)), STRIP_WIDTH);
  const rows = new Map<string, number>();
  for (const result of results)
    if (paperIds.has(result.paperId)) for (const row of result.rows) rows.set(row.entity, (rows.get(row.entity) ?? 0) + 1);

  const tables = new Map<string, RecordTable>();
  const roots: string[] = [];
  // The groups list each entity after its parent, at its depth.
  const ancestors: string[] = [];
  for (const group of groups) {
    ancestors.length = group.depth;
    const parent = ancestors[group.depth - 1];
    tables.set(group.name, { name: group.name, title: group.title, parent, children: [], rows: rows.get(group.name) ?? 0, columns: columns.get(group.name) ?? [], tickWidth });
    if (parent === undefined) roots.push(group.name);
    else tables.get(parent)!.children.push(group.name);
    ancestors.push(group.name);
  }
  return { tables, roots };
}

/** The tables above one, nearest first, to its root; none for a root, an entity the frame places as a root out of a cycle among them. */
export function ancestorsOf(tree: RecordTree, name: string): RecordTable[] {
  const ancestors: RecordTable[] = [];
  for (let table = tree.tables.get(tree.tables.get(name)?.parent ?? ""); table; table = tree.tables.get(table.parent ?? "")) ancestors.push(table);
  return ancestors;
}

/** A row count with its unit: "1 row", "212 rows". */
export const rowsLabel = (rows: number) => `${rows.toLocaleString("en-US")} ${rows === 1 ? "row" : "rows"}`;
