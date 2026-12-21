import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import { labelsOf, markOf, rowsOfEntity } from "../../model/schemaMarks";
import { rowsLabel, type RecordTable } from "../../model/schemaRecords";
import { KindIcon } from "./kinds";
import { RowPanel } from "./RowPanel";

/** A row's height, which every row shares, so the window is found by arithmetic. */
const ROW = 20;
/** The head's height, which holds the column names set upright. */
const HEAD = 88;
/** Rows drawn beyond the ones in view, on each side. */
const MARGIN = 10;
/** The width of one column, and of the row-number column. */
const COLUMN = 20;
const NUMBER = 48;

/**
 * A table's rows as a grid of one mark per cell, only the rows in view and a
 * margin drawn, with the values of the row pointed at, or the one last
 * clicked, in a panel beside it.
 */
export function RowsTab({ frame, paperIds, table }: { frame: FrameRead; paperIds: ReadonlySet<string>; table: RecordTable }) {
  const rows = useMemo(() => rowsOfEntity(frame.results, paperIds, table.name), [frame.results, paperIds, table.name]);
  const labels = useMemo(() => labelsOf(frame.groups), [frame.groups]);
  const columns = table.columns;
  const scroller = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(400);
  const [pointed, setPointed] = useState<number>();
  const [pinned, setPinned] = useState<number>();

  const measure = () => {
    const el = scroller.current;
    if (!el) return;
    setTop(el.scrollTop);
    if (el.clientHeight > 0) setHeight(el.clientHeight);
  };
  useLayoutEffect(() => {
    measure();
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Other rows, as when the shown papers change, leave nothing pointed at or kept.
  useEffect(() => {
    setPointed(undefined);
    setPinned(undefined);
  }, [rows]);
  const id = useId();
  const rowId = (index: number) => `${id}-row-${index}`;

  const first = Math.max(0, Math.floor((top - HEAD) / ROW) - MARGIN);
  const last = Math.min(rows.length, Math.ceil((top + height - HEAD) / ROW) + MARGIN);
  const columnsStyle = { gridTemplateColumns: `${NUMBER}px repeat(${columns.length}, ${COLUMN}px)` };
  const active = pointed ?? pinned;

  const move = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[event.key];
    const to = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : step === undefined ? undefined : (pinned ?? (step > 0 ? -1 : rows.length)) + step;
    if (to === undefined || rows.length === 0) return;
    event.preventDefault();
    setPointed(undefined);
    const index = Math.min(rows.length - 1, Math.max(0, to));
    setPinned(index);
    const el = scroller.current!;
    // The row is brought into view under the sticky head.
    if (index * ROW < el.scrollTop) el.scrollTop = index * ROW;
    else if (HEAD + (index + 1) * ROW > el.scrollTop + el.clientHeight) el.scrollTop = HEAD + (index + 1) * ROW - el.clientHeight;
  };

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{rowsLabel(0)}</p>;
  return (
    <div className="flex min-h-0 flex-1 gap-4" data-testid="rows-tab">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          aria-activedescendant={pinned === undefined ? undefined : rowId(pinned)}
          aria-colcount={columns.length + 1}
          aria-label={`${table.title} rows`}
          aria-rowcount={rows.length + 1}
          className="min-h-28 flex-1 overflow-auto rounded-md border border-mc-line focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-mc-ink-accent"
          data-testid="rows-grid"
          ref={scroller}
          role="grid"
          tabIndex={0}
          onKeyDown={move}
          onMouseLeave={() => setPointed(undefined)}
          onScroll={measure}
        >
          <div className="sticky top-0 z-10 grid items-end border-b border-mc-line bg-background" role="row" style={{ ...columnsStyle, height: HEAD, width: NUMBER + COLUMN * columns.length }}>
            <span className="sticky left-0 z-10 bg-background" role="columnheader"><span className="sr-only">Row</span></span>
            {columns.map((column) => (
              <span
                className="flex h-full items-end justify-center overflow-hidden pb-1 text-xs"
                key={column.field}
                role="columnheader"
                title={column.name}
              >
                <span className="max-h-full truncate" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
                  {column.name}
                </span>
              </span>
            ))}
          </div>
          <div className="relative" role="rowgroup" style={{ height: rows.length * ROW, width: NUMBER + COLUMN * columns.length }}>
            {rows.slice(first, last).map((row, offset) => {
              const index = first + offset;
              return (
                <div
                  aria-rowindex={index + 2}
                  aria-selected={index === pinned}
                  className={cn("absolute inset-x-0 grid cursor-pointer items-center rounded-sm", index === pinned ? "bg-mc-tint-blue-fill" : "hover:bg-muted")}
                  data-pinned={index === pinned}
                  id={rowId(index)}
                  data-row={index}
                  key={index}
                  role="row"
                  style={{ ...columnsStyle, height: ROW, top: index * ROW }}
                  onClick={() => setPinned(index)}
                  onMouseEnter={() => setPointed(index)}
                >
                  <span className={cn("sticky left-0 pr-2 text-right text-xs tabular-nums text-muted-foreground", index === pinned ? "bg-mc-tint-blue-fill" : "bg-background")} role="rowheader">
                    {index + 1}
                  </span>
                  {columns.map((column) => {
                    const mark = markOf(row, column);
                    return (
                      <span className="flex items-center justify-center [--mc-icon-size:14px]" key={column.field} role="gridcell">
                        {mark && <KindIcon of={mark.mark} />}
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <section aria-label="Row values" aria-live="polite" className="min-h-0 w-72 shrink-0 overflow-auto" data-testid="row-panel" tabIndex={0}>
        <RowPanel columns={columns} currentId={frame.currentId} labels={labels} number={(active ?? 0) + 1} row={active === undefined ? undefined : rows[active]} />
      </section>
    </div>
  );
}
