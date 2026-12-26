import { Value_Kind, type Value } from "@metacensus/library-api";

import type { Mark } from "../components/schema/kinds";
import { display } from "../data/api-schema";
import { columnId, type Column } from "./schemaColumns";
import { markOf, present, rowFor, shownOf, valuesOf, type TableRow } from "./schemaMarks";

/** The paper column's id among a table's columns, which no `columnId` equals. */
export const PAPER = "paper";
export type Direction = "ascending" | "descending";
export type Choice = Mark | "empty";
/** A column's filter: a row passes when its cell carries one of the marks or holds one of the values. */
export type Filter = { marks: readonly Choice[]; values: readonly string[] };
export type Tools = { sort?: { column: string; direction: Direction }; groupBy?: string; filters: ReadonlyMap<string, Filter> };
/** One line of the grid: a group's head, `group` undefined for "No value", or a row by its index. */
export type Line = { group: string | undefined; rows: number } | { row: number };

/** A sort key: a number, or text. */
type Key = number | string;
/** One cell as the tools read it: its mark, "empty" for none and undefined in the paper column; its values; and its rank and key for sorting. */
type Cell = { choice: Choice | undefined; values: string[]; rank: number; key: Key | undefined };
/** A column as the tools read it: each row's cell, each of its values' sort key, and the name a value shows by where it is not its own, as a paper's id. */
type ReadColumn = { cells: Cell[]; keys: Map<string, Key>; names?: Map<string, string> };
/** A table's rows as the tools read them, by column id. */
export type ReadTable = { size: number; columns: Map<string, ReadColumn> };

/** The marks in the order a column's panel offers them, "Empty" last. */
const CHOICES: readonly Choice[] = ["read", "printed", "waiting", "gap", "number", "text", "empty"];
/** Each mark's rank in a sort, in either direction. */
const RANKS: Record<Choice, number> = { read: 1, number: 1, text: 1, waiting: 2, printed: 2, gap: 3, empty: 4 };

const collator = new Intl.Collator(undefined, { numeric: true });
/** Numbers before text; numbers by number, text by the collator. */
function compareKeys(a: Key | undefined, b: Key | undefined): number {
  if (a === undefined || b === undefined) return 0;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  return collator.compare(a, b);
}

const finite = (decimal: string | undefined) => (decimal ? Number(decimal) : NaN);

/**
 * Every cell as the tools read it, by column id: `columnId` for a column and
 * `PAPER` for the paper column, whose values are paper ids, so two papers named
 * alike stay apart; built once per table's rows. Each cell is read from the row
 * its column reads, `rowFor`; where none joined, it is empty. A read
 * cell's values are its read terms' labels; a number or text cell's are its
 * values as `display` shows them; any other cell has none. A Quantity sorts by
 * its number where every Quantity in its column shares one scale, else as
 * printed. `papers` are in paper order.
 */
export function readTable(
  rows: readonly TableRow[],
  columns: readonly Column[],
  show: { labels: Map<string, string>; currentId: (vocabulary: string, id: string) => string; papers: readonly { id: string; name: string }[] },
): ReadTable {
  const shown = (value: Value) => display(value, show.labels, show.currentId, false);
  const read = new Map<string, ReadColumn>();

  const order = new Map(show.papers.map((paper, i) => [paper.id, i]));
  const names = new Map(show.papers.map((paper) => [paper.id, paper.name]));
  const papers: ReadColumn = { cells: [], keys: new Map(), names: new Map() };
  for (const { paperId } of rows) {
    const key = order.get(paperId) ?? show.papers.length;
    papers.cells.push({ choice: undefined, values: [paperId], rank: 1, key });
    papers.keys.set(paperId, key);
    papers.names!.set(paperId, names.get(paperId) ?? paperId);
  }
  read.set(PAPER, papers);

  for (const column of columns) {
    const reads = rows.map((entry) => rowFor(entry, column));
    const all = reads.map((row) => {
      if (!row) return [];
      const { field, printed } = valuesOf(row, column);
      return [...field, ...printed];
    });
    const scales = new Set(all.flat().flatMap((value) => (value.kind === Value_Kind.Quantity && value.quantity ? [value.quantity.scale] : [])));
    const keyOf = (value: Value): Key => {
      const quantity = value.kind === Value_Kind.Quantity && scales.size === 1 ? value.quantity : undefined;
      const number = value.kind === Value_Kind.Number ? finite(value.number) : finite(quantity && (quantity.value || quantity.lower?.value));
      return Number.isFinite(number) ? number : shown(value);
    };
    const target: ReadColumn = { cells: [], keys: new Map() };
    reads.forEach((row, i) => {
      const mark = row && markOf(row, column)?.mark;
      if (!row || !mark) return target.cells.push({ choice: "empty", values: [], rank: RANKS.empty, key: undefined });
      const held = mark === "read" ? all[i].filter((value) => value.kind === Value_Kind.Term && value.term?.id) : mark === "number" || mark === "text" ? present(all[i]) : [];
      const values = [...new Set(held.map(shown))];
      held.forEach((value) => target.keys.has(shown(value)) || target.keys.set(shown(value), keyOf(value)));
      const key = held.length > 0 ? keyOf(held[0]) : RANKS[mark] === 2 ? shownOf(row, column, show.labels, show.currentId)?.wording : undefined;
      target.cells.push({ choice: mark, values, rank: RANKS[mark], key });
    });
    read.set(columnId(column), target);
  }
  return { size: rows.length, columns: read };
}

/** The name a column's value shows by: a paper's name for its id, else the value itself. */
export const nameOf = (table: ReadTable, column: string, value: string) => table.columns.get(column)?.names?.get(value) ?? value;

/** Whether row `index` passes every filter: within a column, any of its choices; across columns, every column. */
function passes(table: ReadTable, filters: Tools["filters"], index: number): boolean {
  for (const [id, filter] of filters) {
    const cell = table.columns.get(id)?.cells[index];
    if (cell && !(filter.marks.includes(cell.choice!) || cell.values.some((value) => filter.values.includes(value)))) return false;
  }
  return true;
}

/** The labels a cell groups under: its values in the paper column or where it is read, else none. */
const groupsOf = (cell: Cell) => (cell.choice === undefined || cell.choice === "read" ? cell.values : []);

/**
 * The rows every filter leaves, sorted, under their groups' heads, and how
 * many distinct rows they are. A sort keeps ranks in either direction, flipping
 * only the order within one, and ties keep row order. Groups follow their
 * labels' order, "No value" last, whatever the sort; a row with several labels
 * sits under each.
 */
export function linesOf(table: ReadTable, tools: Tools): { lines: Line[]; shown: number } {
  const rows = Array.from({ length: table.size }, (_, i) => i).filter((i) => passes(table, tools.filters, i));
  const by = tools.sort && table.columns.get(tools.sort.column);
  if (by) {
    const sign = tools.sort!.direction === "ascending" ? 1 : -1;
    rows.sort((a, b) => by.cells[a].rank - by.cells[b].rank || sign * compareKeys(by.cells[a].key, by.cells[b].key) || a - b);
  }
  const grouping = tools.groupBy === undefined ? undefined : table.columns.get(tools.groupBy);
  if (!grouping) return { lines: rows.map((row) => ({ row })), shown: rows.length };

  const groups = new Map<string | undefined, number[]>();
  for (const row of rows) {
    const labels = groupsOf(grouping.cells[row]);
    for (const label of labels.length > 0 ? labels : [undefined]) {
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)!.push(row);
    }
  }
  const order: (string | undefined)[] = [...groups.keys()].filter((label) => label !== undefined).sort((a, b) => compareKeys(grouping.keys.get(a), grouping.keys.get(b)));
  if (groups.has(undefined)) order.push(undefined);
  const lines = order.flatMap((group): Line[] => [{ group, rows: groups.get(group)!.length }, ...groups.get(group)!.map((row) => ({ row }))]);
  return { lines, shown: rows.length };
}

/**
 * A column's choices, from every row, each counted over the rows every other
 * filter leaves: the marks it holds, "empty" where a cell has none, and its
 * values in ascending order; the paper column offers values alone. A row
 * counts once under each of its values.
 */
export function choicesOf(table: ReadTable, column: string, filters: Tools["filters"]): { marks: { choice: Choice; count: number }[]; values: { value: string; count: number }[] } {
  const others = new Map(filters);
  others.delete(column);
  const { cells, keys } = table.columns.get(column)!;
  const byMark = new Map<Choice | undefined, number>();
  const byValue = new Map<string, number>();
  const count = <K>(map: Map<K, number>, key: K) => map.set(key, (map.get(key) ?? 0) + 1);
  cells.forEach((cell, i) => {
    if (!passes(table, others, i)) return;
    count(byMark, cell.choice);
    for (const value of cell.values) count(byValue, value);
  });
  const held = new Set(cells.map((cell) => cell.choice));
  const marks = column === PAPER ? [] : CHOICES.filter((choice) => held.has(choice)).map((choice) => ({ choice, count: byMark.get(choice) ?? 0 }));
  const values = [...keys.keys()].sort((a, b) => compareKeys(keys.get(a), keys.get(b))).map((value) => ({ value, count: byValue.get(value) ?? 0 }));
  return { marks, values };
}

/** What `dropColumns` removed: how many filters, and whether the sort and the grouping. */
export type Removed = { filters: number; sort: boolean; groupBy: boolean };

/** The tools without what reads the given columns: their filters, and a sort or a grouping by one; with what was removed. */
export function dropColumns(tools: Tools, ids: ReadonlySet<string>): { tools: Tools; removed: Removed } {
  const filters = new Map([...tools.filters].filter(([id]) => !ids.has(id)));
  const sort = tools.sort !== undefined && ids.has(tools.sort.column);
  const groupBy = tools.groupBy !== undefined && ids.has(tools.groupBy);
  return {
    tools: { sort: sort ? undefined : tools.sort, groupBy: groupBy ? undefined : tools.groupBy, filters },
    removed: { filters: tools.filters.size - filters.size, sort, groupBy },
  };
}
