import { Card, counted, Preview, Tooltip } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import type { ColumnKind } from "../../model/schemaColumns";
import { CARD_HEIGHT, TAB_WIDTH } from "../../model/schemaLayout";
import { rowsLabel, type RecordTable } from "../../model/schemaRecords";
import { CARD_WIDTH, TICK_GAP } from "../../model/strip";
import { COLUMN_KINDS, Details, tickClass, type Row } from "./kinds";

/** How many of a strip's columns no shown paper filled, in the one phrase its name and its card's preview share. */
const neverFilled = (never: number) => (never === 0 ? "all filled" : `${never} never filled`);

/** The strip's accessible name: the columns with their unit, how many the shown papers never filled, and how many of each kind. */
export function columnsLabel(columns: { filled: boolean; kind: ColumnKind }[]) {
  const never = columns.filter((column) => !column.filled).length;
  const kinds = (Object.keys(COLUMN_KINDS) as ColumnKind[])
    .map((kind) => [kind, columns.filter((column) => column.kind === kind).length] as const)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${count} ${COLUMN_KINDS[kind].label}`);
  return `${columns.length} ${columns.length === 1 ? "field" : "fields"}, ${neverFilled(never)}; ${kinds.join(", ")}`;
}

/** What a card previews: the table's whole title, its rows, and its strip in words, a line per kind with its swatch and count, then how many no shown paper filled. */
export function TableDetails({ table }: { table: RecordTable }) {
  const swatch = "inline-block w-0.75 shrink-0 align-bottom";
  const kinds = (Object.keys(COLUMN_KINDS) as ColumnKind[])
    .map((kind) => [kind, table.columns.filter((column) => column.kind === kind).length] as const)
    .filter(([, n]) => n > 0);
  const never = table.columns.filter((column) => !column.filled).length;
  return (
    <Details
      name={table.title}
      rows={[
        ["Rows", rowsLabel(table.rows)],
        ...kinds.map(([kind, n]): Row => [
          <span className="flex items-end gap-1.5" key={kind}>
            <span aria-hidden="true" className={cn(swatch, tickClass(kind, true))} />
            {COLUMN_KINDS[kind].label}
          </span>,
          counted(n, "field"),
        ]),
        ...(table.columns.length > 0
          ? [
              [
                <span className="flex items-end gap-1.5" key="never">
                  <span aria-hidden="true" className={cn(swatch, tickClass("text", false), "text-mc-ink-secondary")} />
                  Never filled
                </span>,
                counted(never, "field"),
              ] as Row,
            ]
          : []),
      ]}
    />
  );
}

/** How far along the tab its body runs before its point. */
const TAB_BODY = 0.76;
/** A pentagon pointing right: the tab's body, then its point. */
const TAB_SHAPE = `polygon(0 0, ${TAB_BODY * 100}% 0, 100% 50%, ${TAB_BODY * 100}% 100%, 0 100%)`;
/** The card's corner radius, `--mc-radius`. */
const RADIUS = 6;

/** How far the outline sits inside its box, so its stroke is whole. */
const INSET = 0.5;

/** The card's one outline: a rounded rectangle whose right side, where it has a tab, runs into the tab's point. */
function outline(tabbed: boolean) {
  const [left, top, bottom, r] = [INSET, INSET, CARD_HEIGHT - INSET, RADIUS];
  const right = tabbed
    ? `H${CARD_WIDTH + TAB_BODY * TAB_WIDTH} L${CARD_WIDTH + TAB_WIDTH - INSET} ${CARD_HEIGHT / 2} L${CARD_WIDTH + TAB_BODY * TAB_WIDTH} ${bottom}`
    : `H${CARD_WIDTH - left - r} A${r} ${r} 0 0 1 ${CARD_WIDTH - left} ${top + r} V${bottom - r} A${r} ${r} 0 0 1 ${CARD_WIDTH - left - r} ${bottom}`;
  return `M${left + r} ${top} ${right} H${left + r} A${r} ${r} 0 0 1 ${left} ${bottom - r} V${top + r} A${r} ${r} 0 0 1 ${left + r} ${top} Z`;
}

/** The stroke the card's outline takes at rest and when its child tables are shown, which the legend's key draws too. */
export const OUTLINE_STROKE = {
  rest: "stroke-mc-hairline [stroke-width:1]",
  opened: "stroke-mc-blue-mid [stroke-width:1.5]",
};

/** The card's outline as one drawing, at `width` (its natural width unless scaled), which the legend draws as the cards do. */
export function TableOutline({ tabbed, className, pathClassName, width }: { tabbed: boolean; className?: string; pathClassName?: string; width?: number }) {
  const natural = CARD_WIDTH + (tabbed ? TAB_WIDTH : 0);
  return (
    <svg aria-hidden="true" className={className} height={width === undefined ? CARD_HEIGHT : (CARD_HEIGHT * width) / natural} viewBox={`0 0 ${natural} ${CARD_HEIGHT}`} width={width ?? natural}>
      <path className={cn("fill-none", pathClassName)} d={outline(tabbed)} data-outline />
    </svg>
  );
}

type TableCardProps = {
  table: RecordTable;
  /** Whether the table's child tables are shown. */
  opened: boolean;
  selected: boolean;
  onSelect: () => void;
  onToggle: () => void;
};

/**
 * One table of the tree: its name, its row count with the unit, and a strip
 * of one tick per column, coloured by the column's kind: solid and tall where
 * the shown papers filled it, hollow and short where they never did. Every
 * tick has the frame's one width, so the strip's length shows the column
 * count, and a strip past the card clips. The name is the card's one button,
 * stretched over it, previewing `TableDetails`, and selecting is its only action; a table with child
 * tables has a tab on its right edge holding their count, which shows and
 * hides them. Card and tab share one outline, which the pointer over either
 * strokes, and which shows the card's state on the lines' scale.
 */
export function TableCard({ table, opened, selected, onSelect, onToggle }: TableCardProps) {
  const count = table.children.length;
  const state = selected ? "selected" : opened ? "opened" : "rest";
  return (
    <div className="group/card relative h-full" data-state={state}>
      <Card
        level={2}
        className={cn(
          "h-full [&_.mc-card-box]:h-full [&_.mc-card-box]:content-center [&_.mc-card-box]:gap-0.5 [&_.mc-card-box]:border-transparent [&_.mc-card-box]:px-3 [&_.mc-card-box]:py-2 [&_.mc-card-head]:grid-cols-[minmax(0,1fr)_auto] [&_.mc-card-head_.mc-card-meta]:col-start-2 [&_.mc-card-head_.mc-card-meta]:row-start-1",
          count > 0 && "[&_.mc-card-box]:rounded-r-none"
        )}
        meta={rowsLabel(table.rows)}
        title={
          <Preview details={<TableDetails table={table} />}>
            <button
              aria-pressed={selected}
              className="block w-full cursor-pointer truncate bg-transparent p-0 text-left text-inherit after:absolute after:inset-0 after:rounded-[var(--mc-radius)] focus-visible:outline-hidden focus-visible:after:ring-2 focus-visible:after:ring-mc-ink-accent"
              data-table={table.name}
              type="button"
              onClick={onSelect}
            >
              {table.title}
            </button>
          </Preview>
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
      {count > 0 && (
        <Tooltip label={`${opened ? "Hide" : "Show"} the ${count} child ${count === 1 ? "table" : "tables"} of ${table.title}`}>
          <button
            aria-expanded={opened}
            className={cn("group absolute top-0 cursor-pointer border-0 bg-transparent p-0 focus-visible:bg-current focus-visible:outline-hidden", opened ? "text-mc-ink-accent" : "text-mc-ink-secondary")}
            data-tab={table.name}
            data-opened={opened}
            style={{ left: CARD_WIDTH, width: TAB_WIDTH, height: CARD_HEIGHT, clipPath: TAB_SHAPE }}
            type="button"
            onClick={onToggle}
          >
            {/* The fill is a chevron of its own, so focus shows the button's colour as a ring around it inside the clip. */}
            <span
              className={cn(
                "absolute inset-0 flex items-center justify-center pr-2.5 text-sm font-semibold tabular-nums group-focus-visible:inset-0.5",
                opened ? "bg-mc-tint-blue-fill" : "bg-mc-tint-grey-fill"
              )}
              data-tab-fill
              style={{ clipPath: TAB_SHAPE }}
            >
              {count}
            </span>
          </button>
        </Tooltip>
      )}
      {/* Drawn over both parts, so the one stroke shows above the tab's fill. */}
      <TableOutline
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        pathClassName={cn(
          state === "selected" && "stroke-mc-line-accent [stroke-width:3]",
          state !== "selected" && "group-has-[button:hover]/card:stroke-mc-ink-accent group-has-[button:hover]/card:[stroke-width:2]",
          state === "opened" && OUTLINE_STROKE.opened,
          state === "rest" && OUTLINE_STROKE.rest
        )}
        tabbed={count > 0}
        width={CARD_WIDTH + (count > 0 ? TAB_WIDTH : 0)}
      />
    </div>
  );
}
