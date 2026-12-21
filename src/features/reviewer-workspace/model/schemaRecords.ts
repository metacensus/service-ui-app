import type { FrameRead } from "../data/api-schema";
import { STRIP_WIDTH } from "../components/schema/TableCard";
import { columnsOf, type Column } from "./schemaColumns";

/** The widest a tick is drawn, in px. */
export const TICK_MAX = 3;
/** The gap between ticks, in px. */
export const TICK_GAP = 1;

/**
 * The width of one tick in every strip of a frame: the widest a tick goes,
 * or less where the frame's largest table would not fit `stripWidth`, and
 * never under 1px (a strip past that clips). A strip's length then shows its
 * column count.
 */
export function tickWidthOf(maxColumns: number, stripWidth: number) {
  if (maxColumns <= 0) return TICK_MAX;
  return Math.max(1, Math.min(TICK_MAX, (stripWidth - (maxColumns - 1) * TICK_GAP) / maxColumns));
}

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

/** A row count with its unit: "1 row", "212 rows". */
export const rowsLabel = (rows: number) => `${rows.toLocaleString("en-US")} ${rows === 1 ? "row" : "rows"}`;

/**
 * The levels the tree shows left to right: the roots, then the children of
 * each opened table in the level before it, in that level's order. A table
 * is opened by its name, and one whose parent is folded or not shown is not
 * reached.
 */
export function levelsOf(tree: RecordTree, opened: ReadonlySet<string>): string[][] {
  const levels: string[][] = [];
  for (let level = tree.roots; level.length > 0; ) {
    levels.push(level);
    level = level.filter((name) => opened.has(name)).flatMap((name) => tree.tables.get(name)!.children);
  }
  return levels;
}
