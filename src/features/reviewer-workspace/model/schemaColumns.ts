import { Value_Kind, type Result } from "@metacensus/library-api";

import type { FrameRead } from "../data/api-schema";
import { cellKey, fieldNames } from "./fieldNames";

/** What a column holds, for the strip's colour: the first of these that holds, in this order. */
export type ColumnKind = "key" | "term" | "computed" | "number" | "text";

/** One column of an entity's table: a field, with the printed field that holds the label as the paper printed it. */
export type Column = {
  /** The field's name, which identifies it within its entity. */
  field: string;
  /** The field's name in the summary, as `fieldNames` gives it. */
  name: string;
  /** The field's kind: a field its entity's key names is `key`; else one filled by a rule is `computed`; else one with a vocabulary is `term`; else a number, integer or quantity is `number`; anything else is `text`. */
  kind: ColumnKind;
  /** The field it folds in: `Field.printed_field`; undefined for none. */
  printed: string | undefined;
  /** Whether a row among the shown papers' results holds a value in the field or its printed field that is not `Missing`. */
  filled: boolean;
};

type Entities = FrameRead["entities"];

/** A field's column kind. */
export function kindOf(entity: Entities[number], field: Entities[number]["fields"][number]): ColumnKind {
  if (entity.key.includes(field.name)) return "key";
  if (field.computed !== undefined) return "computed";
  if (field.vocabulary !== "") return "term";
  if (field.type === "number" || field.type === "integer" || field.type === "quantity") return "number";
  return "text";
}

/**
 * Each entity's columns, in its fields' order. A field is a column unless
 * another field of the entity names it as its `printed_field`, which folds it
 * into that field's column; a printed field several fields read folds into
 * each, and one no field reads stays a column of its own. A column is filled
 * when a row of its entity, among the results of the papers in `paperIds`,
 * has a value in its field or its printed field that is not `Missing`.
 */
export function columnsOf(entities: Entities, results: readonly Result[], paperIds: ReadonlySet<string>): Map<string, Column[]> {
  const names = fieldNames(entities);
  const held = new Set<string>();
  for (const result of results)
    if (paperIds.has(result.paperId))
      for (const row of result.rows)
        for (const cell of row.cells)
          if (cell.values.some((value) => value.kind !== Value_Kind.Missing)) held.add(cellKey(row.entity, cell.field));

  return new Map(
    entities.map((entity) => {
      const folded = (name: string) => entity.fields.some((other) => other.name !== name && other.printedField === name);
      const columns = entity.fields
        .filter((field) => !folded(field.name))
        .map((field) => ({
          field: field.name,
          name: names.get(cellKey(entity.name, field.name))!,
          kind: kindOf(entity, field),
          printed: field.printedField === "" ? undefined : field.printedField,
          filled: held.has(cellKey(entity.name, field.name)) || (field.printedField !== "" && held.has(cellKey(entity.name, field.printedField))),
        }));
      return [entity.name, columns] as const;
    })
  );
}
