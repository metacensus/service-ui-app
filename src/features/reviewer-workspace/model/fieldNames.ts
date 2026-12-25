import type { Run } from "@metacensus/library-api";
import { runEntityName, runFieldName } from "@metacensus/library-ui";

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

/** A field as a member reads it, from its name in the summary: a name qualified by its entity says so, as "Entity: field". */
export function summaryFieldName(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot < 1) return runFieldName("", name);
  const entity = name.slice(0, dot);
  return `${runEntityName(entity)}: ${runFieldName(entity, name)}`;
}
