import { Value_Kind, type Result, type Value } from "@metacensus/library-api";

import { display } from "../data/api-schema";
import type { Mark } from "../components/schema/kinds";
import type { SchemaGroup } from "../types";
import { cellKey } from "./fieldNames";
import type { Column } from "./schemaColumns";

type Row = Result["rows"][number];

/** A cell's mark, with the reason a gap gives. */
export type CellMark = { mark: Mark; reason?: string };

/** What the row's cell holds in a column: the field's values, and those of its folded printed field. */
export function valuesOf(row: Row, column: Column) {
  const of = (name: string | undefined) => row.cells.find((cell) => cell.field === name)?.values ?? [];
  return { field: of(column.field), printed: of(column.printed) };
}

const isMissing = (value: Value) => value.kind === Value_Kind.Missing;
/** Whether a value is one: not `Missing`, and not an empty Text or Number. */
const hasValue = (value: Value) =>
  !isMissing(value) && value.kind !== Value_Kind.Unspecified && !(value.kind === Value_Kind.Text && value.text === "") && !(value.kind === Value_Kind.Number && value.number === "");
export const present = (values: Value[]) => values.filter(hasValue);

/**
 * The mark of one cell, the first rule that holds: a Term with an id is read
 * into a value; a Term with no id is waiting for one; no value in the field, or
 * only a `Missing`, with a value in the folded printed field, is printed and not
 * read; a `Missing` is a gap, with its reason; a Number or Quantity is a
 * number; Text or a Flag is text. A cell empty in both fields has no mark.
 */
export function markOf(row: Row, column: Column): CellMark | undefined {
  const { field, printed } = valuesOf(row, column);
  const values = [...field, ...printed];
  const terms = values.filter((value) => value.kind === Value_Kind.Term && value.term);
  if (terms.some((value) => value.term!.id)) return { mark: "read" };
  if (terms.length > 0) return { mark: "waiting" };
  if (present(field).length === 0 && present(printed).length > 0) return { mark: "printed" };
  const missing = field.find(isMissing) ?? printed.find(isMissing);
  if (missing) return { mark: "gap", reason: missing.missing };
  if (present(values).some((value) => value.kind === Value_Kind.Number || value.kind === Value_Kind.Quantity)) return { mark: "number" };
  if (present(values).some((value) => value.kind === Value_Kind.Text || value.kind === Value_Kind.Flag)) return { mark: "text" };
  return undefined;
}

/** A cell as the side panel shows it: a value's label, a wording to quote, a gap's reason, or a number or text as printed. */
export type CellShown = CellMark & { label?: string; wording?: string; text?: string };

/** The entries of every group, by vocabulary and id, as `display` reads them. */
export function labelsOf(groups: readonly SchemaGroup[]): Map<string, string> {
  return new Map(groups.flatMap((group) => group.labels.map((entry) => [cellKey(entry.vocabulary, entry.id), entry.label] as const)));
}

/** What the side panel shows for one cell, by the rule that marks it; undefined where no mark is drawn. */
export function shownOf(row: Row, column: Column, labels: Map<string, string>, currentId: (vocabulary: string, id: string) => string): CellShown | undefined {
  const marked = markOf(row, column);
  if (!marked) return undefined;
  const show = (value: Value) => display(value, labels, currentId, false);
  const { field, printed } = valuesOf(row, column);
  const values = [...field, ...printed];
  const joined = (list: Value[]) => present(list).map(show).join(", ");
  switch (marked.mark) {
    case "read": {
      const terms = values.filter((value) => value.kind === Value_Kind.Term && value.term?.id);
      const label = terms.map(show).join(", ");
      const wording = terms.map((term) => term.term!.printed).filter(Boolean).join(", ") || joined(printed);
      return { ...marked, label, wording: wording && wording !== label ? wording : undefined };
    }
    case "waiting":
      return { ...marked, wording: values.find((value) => value.kind === Value_Kind.Term && value.term)!.term!.printed };
    case "printed":
      return { ...marked, wording: joined(printed) };
    case "gap":
      return marked;
    default:
      return { ...marked, text: joined(values) };
  }
}

/** A row of a table, with the row each ancestor table's columns read, by the table's name; a table the chain does not reach is absent. */
export type TableRow = { paperId: string; row: Row; up: ReadonlyMap<string, Row> };

/** The `up` of every row that joins nothing. */
const NONE: ReadonlyMap<string, Row> = new Map();

/**
 * The rows of one entity among the papers shown, each with its paper's id: in
 * result order, then row order. Each row joins up `ancestors`, the tables above
 * it by name, nearest first: its `parent_key` names a row of its own result,
 * which joins when it is of the next ancestor table, and so on to the last. The
 * walk stops at a key no row of that table holds, so a sibling's or a child's
 * row never joins, and the tables above that point are absent from `up`.
 */
export function rowsOfEntity(results: readonly Result[], paperIds: ReadonlySet<string>, entity: string, ancestors: readonly string[] = []): TableRow[] {
  const wanted = new Set(ancestors);
  return results
    .filter((result) => paperIds.has(result.paperId))
    .flatMap((result) => {
      // A result's keys are unique per entity, so a table and a key name one row.
      const byKey = new Map<string, Row>();
      if (ancestors.length > 0) for (const row of result.rows) if (wanted.has(row.entity)) byKey.set(cellKey(row.entity, row.key), row);
      return result.rows
        .filter((row) => row.entity === entity)
        .map((row) => {
          let up: Map<string, Row> | undefined;
          let at = row;
          for (const table of ancestors) {
            const parent = at.parentKey === "" ? undefined : byKey.get(cellKey(table, at.parentKey));
            if (!parent) break;
            (up ??= new Map()).set(table, parent);
            at = parent;
          }
          return { paperId: result.paperId, row, up: up ?? NONE };
        });
    });
}

/** The row a column reads: the row itself for its own table's columns, else its ancestor's, undefined where none joined. */
export const rowFor = (entry: TableRow, column: Column): Row | undefined => (column.table === entry.row.entity ? entry.row : entry.up.get(column.table));
