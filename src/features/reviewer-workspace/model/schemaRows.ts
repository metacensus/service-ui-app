import { runFieldName } from "@metacensus/library-ui";

import type { Column } from "./schemaColumns";

/** What a rows grid's cells draw, in order: a mark, then its short text, then its full text. */
export const LEVELS = ["Marks", "Short values", "Full text"] as const;
export type Level = 0 | 1 | 2;

/** The most characters a head's width grows to; a longer head clips. */
const HEAD_CHARS = 24;

/** Each column's head: `runFieldName`, the name Mapping gives the field, or its whole field name, spaced the same way, where that would read as another column's of the same table. Columns of different tables may share a head. */
export function headsOf(columns: readonly Column[]): string[] {
  const stripped = columns.map((column) => runFieldName(column.table, column.field));
  return columns.map((column, i) => {
    const taken = columns.some((other, j) => j !== i && other.table === column.table && (stripped[j] === stripped[i] || runFieldName("", other.field) === stripped[i]));
    return taken ? runFieldName("", column.field) : stripped[i];
  });
}

/** The width of a head's sort-and-filter button, beside its name. */
export const SLOT = "2.25rem";

/** The width of a head's pin, after its `SLOT`. */
const PIN = "2rem";

/** A column's CSS grid track at a level, as wide as its head up to `HEAD_CHARS`, its `SLOT` and its `PIN`. */
export function trackOf(column: Column, head: string, level: Level): string {
  const narrow = column.kind === "key" || column.kind === "number";
  const least = [2, narrow ? 6 : 10, narrow ? 8 : 20][level];
  return `max(${least}rem, calc(${Math.min(head.length, HEAD_CHARS)}ch + 1rem + ${SLOT} + ${PIN}))`;
}
