import type { FrameRead } from "../data/api-schema";
import { cellKey, fieldNames } from "./fieldNames";

/** One line of an entity's mapping list: a field, or a field's printed wording. */
export type MappingEntry = {
  /** Identifies the line among its entity's: the field's own name. */
  key: string;
  /** The name the summary shows, via `fieldNames`. */
  name: string;
  kind: "field" | "wording";
};

/** A field holding printed wording, with the fields that read it. */
export type PrintedEntry = MappingEntry & { readers: MappingEntry[] };

export type Mapping = {
  /** Fields some field names as its `printed_field`, each with its readers, in the entity's order. */
  printed: PrintedEntry[];
  /** Fields with no printed field, other than the printed fields themselves and the stated ones. */
  unprinted: MappingEntry[];
  /** Fields printed in the paper that no field reads: `mode` "stated", named by no `printed_field`. */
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

  const held = new Set(entity.fields.map((field) => field.name));
  const printedNames = [...entity.fields.map((field) => field.name).filter((name) => readers.has(name)), ...[...readers.keys()].filter((name) => !held.has(name))];
  return {
    printed: printedNames.map((name) => ({ ...entry(name, "wording"), readers: readers.get(name)! })),
    unprinted: entity.fields
      .filter((field) => !field.printedField && !readers.has(field.name) && field.mode !== "stated")
      .map((field) => entry(field.name, "field")),
    unread: entity.fields.filter((field) => field.mode === "stated" && !readers.has(field.name)).map((field) => entry(field.name, "wording")),
  };
}
