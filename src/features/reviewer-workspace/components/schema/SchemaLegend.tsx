import { Menu } from "@metacensus/library-ui";
import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import type { ColumnKind } from "../../model/schemaColumns";
import { frameName } from "../../model/schemaFrames";
import { COLUMN_KINDS, tickClass } from "./kinds";
import { OUTLINE_STROKE, TableOutline } from "./TableCard";

/** Each column kind's tick and word, then the hollow tick of a column no shown paper filled. */
function StripKey() {
  const swatch = "inline-block w-0.75 align-bottom";
  return (
    <ul aria-label="Strip key" className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0" data-strip-legend>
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

/** The key draws the outline scaled down, so its stroke keeps the cards' width. */
const NON_SCALING = "[vector-effect:non-scaling-stroke]";

/** The tabbed card's outline at rest, then expanded, each in the stroke colour the cards give that state, with what it means. */
function TableKey() {
  return (
    <ul aria-label="Table key" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0" data-table-legend>
      <li className="flex items-center gap-1.5" data-table-key="table">
        <TableOutline pathClassName={cn(OUTLINE_STROKE.rest, NON_SCALING)} tabbed width={40} />
        table: its tab counts its child tables, and shows them
      </li>
      <li className="flex items-center gap-1.5" data-table-key="expanded">
        <TableOutline pathClassName={cn(OUTLINE_STROKE.opened, NON_SCALING)} tabbed width={40} />
        expanded table: its child tables are shown
      </li>
    </ul>
  );
}

/** Sticks to the viewport's bottom while the box holding it scrolls, and rests at that box's foot: the schema's version and digest, chosen from among a run's schemas, the strip key and the table key. */
export function SchemaLegend({ frames, frame, onSelect }: { frames: FrameRead[]; frame: FrameRead; onSelect: (sha256: string) => void }) {
  return (
    <aside
      aria-label="Legend"
      className={cn(
        "sticky bottom-4 z-20 mt-4 flex w-fit max-w-full flex-col gap-2 rounded-lg border border-mc-line bg-background px-3 py-2 text-xs text-mc-ink-secondary shadow-md",
        "[body:has([data-testid=table-drawer])_&]:bottom-[calc(var(--schema-drawer)+1rem)]",
        // An expanded drawer covers the view, so the legend's menu must not take focus behind it.
        "[body:has([data-testid=table-drawer][data-expanded])_&]:hidden"
      )}
      data-testid="schema-legend"
    >
      {frames.length > 1 ? (
        <Menu
          align="start"
          items={frames.map((entry) => ({ id: entry.sha256, label: `${frameName(entry)} · ${entry.paperIds.length} ${entry.paperIds.length === 1 ? "paper" : "papers"}` }))}
          onSelectionChange={onSelect}
          selected={frame.sha256}
          selectionMode="single"
          trigger={`Schema ${frameName(frame)}`}
          variant="text"
        />
      ) : (
        <p className="m-0 font-mono">Schema {frameName(frame)}</p>
      )}
      <StripKey />
      <TableKey />
    </aside>
  );
}
