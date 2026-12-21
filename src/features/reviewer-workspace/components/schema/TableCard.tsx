import { Card } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import type { ColumnKind } from "../../model/schemaColumns";
import { rowsLabel, type RecordTable } from "../../model/schemaRecords";
import { CARD_WIDTH, TICK_GAP } from "../../model/strip";
import { COLUMN_KINDS } from "./kinds";

export { CARD_WIDTH };
/** A card's height, which no content changes. */
export const CARD_HEIGHT = 64;

/** A tick's classes: its kind's colour, tall and solid where filled, short and hollow where not. */
const tickClass = (kind: ColumnKind, filled: boolean) =>
  cn("shrink-0", COLUMN_KINDS[kind].className, filled ? "h-3 bg-current" : "h-2 bg-current/25 shadow-[inset_0_0_0_1px_currentColor]");

/** The strip's accessible name: the columns with their unit, how many the shown papers never filled, and how many of each kind. */
export function columnsLabel(columns: { filled: boolean; kind: ColumnKind }[]) {
  const never = columns.filter((column) => !column.filled).length;
  const kinds = (Object.keys(COLUMN_KINDS) as ColumnKind[])
    .map((kind) => [kind, columns.filter((column) => column.kind === kind).length] as const)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${count} ${COLUMN_KINDS[kind].label}`);
  return `${columns.length} ${columns.length === 1 ? "field" : "fields"}, ${never === 0 ? "all filled" : `${never} never filled`}; ${kinds.join(", ")}`;
}

type TableCardProps = {
  table: RecordTable;
  /** Whether the table's child tables are shown: a quiet mark beside selection's. */
  opened: boolean;
  selected: boolean;
  onSelect: () => void;
};

/**
 * One table of the tree: its name, its row count with the unit, and a strip
 * of one tick per column, coloured by the column's kind: solid and tall where
 * the shown papers filled it, hollow and short where they never did. Every
 * tick has the frame's one width, so the strip's length shows the column
 * count, and a strip past the card clips. The name
 * is the card's one button, stretched over it, and selecting is its only
 * action; opening child tables belongs to the arrow beside the card.
 */
export function TableCard({ table, opened, selected, onSelect }: TableCardProps) {
  return (
    <Card
      level={2}
      className={cn(
        "h-full [&_.mc-card-box]:h-full [&_.mc-card-box]:content-center [&_.mc-card-box]:gap-0.5 [&_.mc-card-box]:px-3 [&_.mc-card-box]:py-2",
        selected
          ? "[&_.mc-card-box]:border-mc-line-accent [&_.mc-card-box]:ring-2 [&_.mc-card-box]:ring-mc-line-accent"
          : opened && "[&_.mc-card-box]:border-mc-blue-mid"
      )}
      meta={rowsLabel(table.rows)}
      title={
        <button
          aria-pressed={selected}
          className="block w-full cursor-pointer truncate bg-transparent p-0 text-left text-inherit after:absolute after:inset-0 after:rounded-[var(--mc-radius)] focus-visible:outline-hidden focus-visible:after:ring-2 focus-visible:after:ring-mc-ink-accent"
          data-table={table.name}
          type="button"
          onClick={onSelect}
        >
          {table.title}
        </button>
      }
    >
      {table.columns.length > 0 && (
        <div aria-label={columnsLabel(table.columns)} className="flex h-3 items-end overflow-hidden" data-strip role="img" style={{ gap: TICK_GAP }}>
          {table.columns.map((column) => (
            <span
              className={tickClass(column.kind, column.filled)}
              data-filled={column.filled}
              data-kind={column.kind}
              key={column.field}
              style={{ width: table.tickWidth }}
            />
          ))}
        </div>
      )}
    </Card>
  );
}

/** The key to every strip: a swatch tick and a word for each column kind, and a hollow one for a column no shown paper filled. */
export function StripLegend() {
  const swatch = "inline-block w-[3px] align-bottom";
  return (
    <ul aria-label="Strip key" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-mc-ink-secondary" data-strip-legend>
      {(Object.keys(COLUMN_KINDS) as ColumnKind[]).map((kind) => (
        <li className="flex items-end gap-1.5" key={kind}>
          <span aria-hidden className={cn(swatch, tickClass(kind, true))} />
          {COLUMN_KINDS[kind].label}
        </li>
      ))}
      <li className="flex items-end gap-1.5">
        <span aria-hidden className={cn(swatch, tickClass("text", false), "text-mc-ink-secondary")} />
        never filled
      </li>
    </ul>
  );
}
