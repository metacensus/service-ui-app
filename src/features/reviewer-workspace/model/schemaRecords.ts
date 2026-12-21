import type { Result } from "@metacensus/library-api";

import type { SchemaGroup } from "../types";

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
};

export type RecordTree = {
  tables: Map<string, RecordTable>;
  /** The root tables' names, in the frame's order. */
  roots: string[];
};

/**
 * A frame's tables as a record tree. Each table's parent and order come from
 * the frame's groups, which place an entity in a parent cycle as a root. Its
 * row count is the rows of its entity among the results of the shown papers:
 * `results` are the frame's results read so far, and `paperIds` the papers
 * shown.
 */
export function recordTreeOf(groups: SchemaGroup[], results: Result[], paperIds: ReadonlySet<string>): RecordTree {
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
    tables.set(group.name, { name: group.name, title: group.title, parent, children: [], rows: rows.get(group.name) ?? 0 });
    if (parent === undefined) roots.push(group.name);
    else tables.get(parent)!.children.push(group.name);
    ancestors.push(group.name);
  }
  return { tables, roots };
}

/** A row count with its unit: "1 row", "212 rows". */
export const rowsLabel = (rows: number) => `${rows.toLocaleString("en-US")} ${rows === 1 ? "row" : "rows"}`;

/**
 * The columns the tree shows left to right: the roots, then the children of
 * each opened table in the column before it, in that column's order. A table
 * is opened by its name, and one whose parent is folded or not shown is not
 * reached.
 */
export function columnsOf(tree: RecordTree, opened: ReadonlySet<string>): string[][] {
  const columns: string[][] = [];
  for (let column = tree.roots; column.length > 0; ) {
    columns.push(column);
    column = column.filter((name) => opened.has(name)).flatMap((name) => tree.tables.get(name)!.children);
  }
  return columns;
}
