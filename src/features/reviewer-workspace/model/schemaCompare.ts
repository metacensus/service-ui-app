import type { Column } from "./schemaColumns";
import type { CellShown } from "./schemaMarks";

/** One field of the pinned rows: its column, each row's cell as shown, and whether they read differently. */
export type CompareLine = { column: Column; cells: (CellShown | undefined)[]; differs: boolean };

/** Whether two cells read alike: both empty, or the same mark, label, wording, reason and text. */
const alike = (a: CellShown | undefined, b: CellShown | undefined) =>
  a === b || (a !== undefined && b !== undefined && a.mark === b.mark && a.label === b.label && a.wording === b.wording && a.reason === b.reason && a.text === b.text);

/** A line per column some row fills, in column order; with fewer than two rows nothing differs. */
export function compareLines<R>(rows: readonly R[], columns: readonly Column[], shownAt: (row: R, column: Column) => CellShown | undefined): CompareLine[] {
  return columns.flatMap((column) => {
    const cells = rows.map((row) => shownAt(row, column));
    if (cells.every((cell) => cell === undefined)) return [];
    return [{ column, cells, differs: cells.some((cell) => !alike(cell, cells[0])) }];
  });
}
