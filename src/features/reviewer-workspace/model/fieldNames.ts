import type { Run } from "@metacensus/library-api";
import { runEntityName, runFieldNames } from "@metacensus/library-ui";

export const cellKey = (entity: string, field: string) => JSON.stringify([entity, field]);

/** A field's name in the summary: bare, or qualified by its entity where two entities share it. */
export function fieldNames(entities: { name: string; fields: { name: string }[] }[]): Map<string, string> {
  const uses = new Map<string, number>();
  for (const entity of entities)
    for (const field of entity.fields) uses.set(field.name, (uses.get(field.name) ?? 0) + 1);
  return new Map(
    entities.flatMap((entity) =>
      entity.fields.map(
        (field) =>
          [
            cellKey(entity.name, field.name),
            uses.get(field.name)! > 1 ? `${entity.name}.${field.name}` : field.name,
          ] as const
      )
    )
  );
}

/** A cell's field by its summary name, in the run's frame for `schemaVersion`; a field the frame does not hold keeps its own name. */
export function fieldNamer(run: Run, schemaVersion: string) {
  const names = fieldNames(run.frames.find((frame) => frame.version === schemaVersion)?.entities ?? []);
  return (entity: string, field: string) => names.get(cellKey(entity, field)) ?? field;
}

/**
 * A field as a member reads it, from its name in the summary: a name qualified by its entity says so, as "Entity: field".
 * The qualifier is the longest of `entities` the name starts with, so an entity name holding a dot splits correctly;
 * without a known one, it is what precedes the last dot.
 */
export function summaryFieldName(name: string, entities: readonly string[] = []): string {
  const known = entities.filter((entity) => name.startsWith(`${entity}.`) && name.length > entity.length + 1);
  const entity = known.sort((a, b) => b.length - a.length)[0] ?? name.slice(0, Math.max(name.lastIndexOf("."), 0));
  if (entity === "") return runFieldNames("", [name])[0];
  return `${runEntityName(entity)}: ${runFieldNames(entity, [name.slice(entity.length + 1)])[0]}`;
}
