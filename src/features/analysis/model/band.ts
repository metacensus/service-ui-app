import { Value_Kind, type Result, type ResultRow, type Run, type RunFrame_Entity } from "@metacensus/library-api";
import { cellText } from "@/features/extraction";

export type BandRow = {
  row: ResultRow;
  /** 1-based, in the entity's rows. */
  position: number;
  /** The parent row's key-field values, else its position in its table, else the row's `parentKey`; unset for a root. */
  within?: string;
};

export type BandTable = {
  entity: string;
  /** 0 for a root; the parent chain's length otherwise. */
  depth: number;
  /** In the frame's order. */
  fields: string[];
  /** The fields no row of this table fills. */
  empty: string[];
  /** It has children and no key fields, so its rows are told apart by position. */
  numbered: boolean;
  rows: BandRow[];
};

/** The tables of the result's rows, drawn from the frame its `schemaVersion` names alone. */
export function bandOf(run: Run, result: Result): { tables: BandTable[]; stray: number } {
  const entities = run.frames.find((f) => f.version === result.schemaVersion)?.entities ?? [];
  const byName = new Map(entities.map((e) => [e.name, e]));
  const known = result.rows.filter((r) => byName.has(r.entity));
  const rowsOf = (entity: string) => known.filter((r) => r.entity === entity);
  const byKey = new Map(known.map((r) => [r.key, r]));
  const position = (row: ResultRow) => rowsOf(row.entity).indexOf(row) + 1;

  const depth = (entity: RunFrame_Entity): number => {
    const seen = new Set([entity.name]);
    let steps = 0;
    for (let up = byName.get(entity.parent); up && !seen.has(up.name); up = byName.get(up.parent)) {
      seen.add(up.name);
      steps++;
    }
    return steps;
  };

  const within = (row: ResultRow): string | undefined => {
    if (!row.parentKey) return undefined;
    const parent = byKey.get(row.parentKey);
    if (!parent) return row.parentKey;
    const keys = byName.get(parent.entity)?.key ?? [];
    if (keys.length === 0) return String(position(parent));
    return keys
      .map((k) => {
        const cell = parent.cells.find((c) => c.field === k);
        return cell ? cellText(cell) : "";
      })
      .join(", ");
  };

  const tables = entities
    .filter((e) => rowsOf(e.name).length > 0)
    .map((e): BandTable => {
      const rows = rowsOf(e.name).map((row, i) => ({ row, position: i + 1, within: within(row) }));
      const filled = new Set(rows.flatMap(({ row }) => row.cells.filter((c) => c.values.length > 0).map((c) => c.field)));
      const fields = e.fields.map((f) => f.name);
      return {
        entity: e.name,
        depth: depth(e),
        fields,
        empty: fields.filter((f) => !filled.has(f)),
        numbered: e.key.length === 0 && entities.some((c) => c.parent === e.name),
        rows,
      };
    });

  return { tables, stray: result.rows.length - known.length };
}

/** The rows of a result, and the cells among them that hold a value other than `Missing`. */
export function countsOf(result: Result): { rows: number; values: number } {
  const values = result.rows.reduce(
    (n, row) => n + row.cells.filter((c) => c.values.some((v) => v.kind !== Value_Kind.Missing)).length,
    0,
  );
  return { rows: result.rows.length, values };
}
