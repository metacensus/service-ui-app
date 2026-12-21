import { Card } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import { rowsLabel, type RecordTable } from "../../model/schemaRecords";

/** A card's size, which no content changes. */
export const CARD_WIDTH = 200;
export const CARD_HEIGHT = 64;

type TableCardProps = {
  table: RecordTable;
  /** Whether the table's child tables are shown: a quiet mark beside selection's. */
  opened: boolean;
  selected: boolean;
  onSelect: () => void;
};

/**
 * One table of the tree: its name and its row count with the unit. The name
 * is the card's one button, stretched over it, and selecting is its only
 * action; opening child tables belongs to the arrow beside the card.
 */
export function TableCard({ table, opened, selected, onSelect }: TableCardProps) {
  return (
    <Card
      level={2}
      className={cn(
        "h-full [&_.mc-card-box]:h-full [&_.mc-card-box]:content-center [&_.mc-card-box]:gap-0.5 [&_.mc-card-box]:p-3",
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
    />
  );
}
