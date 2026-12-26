import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { useParams } from "@tanstack/react-router";
import { Tooltip } from "@metacensus/library-ui";

import { useTopicPapers } from "@/features/papers";
import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import type { Column } from "../../model/schemaColumns";
import { labelsOf, rowsOfEntity } from "../../model/schemaMarks";
import { rowsLabel, type RecordTable } from "../../model/schemaRecords";
import { HEAD_CHARS, headsOf, LEVELS, trackOf, type Level } from "../../model/schemaRows";
import { FOCUS, RowCell } from "./RowCell";
import { RowPanel } from "./RowPanel";

/** A row's height, which every row shares at every level, so the window is found by arithmetic. */
const ROW = 20;
/** The head's height. */
const HEAD = 32;
/** Rows drawn beyond the ones in view, on each side. */
const MARGIN = 10;
/** The paper column's track, which stays in view as the grid scrolls sideways. */
const PAPER = "10rem";

type Entry = ReturnType<typeof rowsOfEntity>[number];
/** The grid's one tab stop: a row, -1 for the head, and a column, 0 for the paper. */
type Cursor = { row: number; col: number };
const startOf = (columns: readonly Column[]): Cursor => ({ row: 0, col: columns.length > 0 ? 1 : 0 });

/** A table's rows as a grid, or the words for none. */
export function RowsTab({ frame, paperIds, table }: { frame: FrameRead; paperIds: ReadonlySet<string>; table: RecordTable }) {
  const rows = useMemo(() => rowsOfEntity(frame.results, paperIds, table.name), [frame.results, paperIds, table.name]);
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{rowsLabel(0)}</p>;
  return <RowsGrid frame={frame} rows={rows} table={table} />;
}

/**
 * A table's rows as a grid, one line each, only the rows in view and a margin
 * drawn, under a density dial that sets what every cell draws; a column opened
 * from its head draws its full text whatever the dial says. The values of the
 * row pointed at, or the one last focused or pressed, show in a panel beside it.
 */
function RowsGrid({ frame, rows, table }: { frame: FrameRead; rows: Entry[]; table: RecordTable }) {
  const columns = table.columns;
  const labels = useMemo(() => labelsOf(frame.groups), [frame.groups]);
  const heads = useMemo(() => headsOf(table.name, columns), [table.name, columns]);
  const { topicId } = useParams({ strict: false }) as { topicId: string };
  const { name } = useTopicPapers(topicId);
  const [level, setLevel] = useState<Level>(0);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const levels = useMemo(() => columns.map((column) => (opened.has(column.field) ? 2 : level)), [columns, opened, level]);
  const template = [PAPER, ...columns.map((column, i) => trackOf(column, heads[i], levels[i]))].join(" ");

  const scroller = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(400);
  const [pointed, setPointed] = useState<number>();
  const [pinned, setPinned] = useState<number>();
  const [cursor, setCursor] = useState(() => startOf(columns));
  const focusing = useRef(false);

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
  // Other rows, as when the shown papers change, leave nothing pointed at or kept, and the tab stop at the start.
  useEffect(() => {
    setPointed(undefined);
    setPinned(undefined);
    setCursor(startOf(columns));
  }, [rows, columns]);
  // A key move focuses the cell it reached once that cell is drawn, and scrolls the grid alone by the least that shows it clear of the sticky head and paper column.
  useLayoutEffect(() => {
    const grid = scroller.current;
    if (!focusing.current || !grid) return;
    focusing.current = false;
    const el = grid.querySelector<HTMLElement>(`${cursor.row < 0 ? "[data-head]" : `[data-row="${cursor.row}"]`} [data-col="${cursor.col}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    const paper = grid.querySelector<HTMLElement>('[data-head] [data-col="0"]')!.offsetWidth;
    if (cursor.col === 0) grid.scrollLeft = 0;
    else if (el.offsetLeft - paper < grid.scrollLeft) grid.scrollLeft = el.offsetLeft - paper;
    else if (el.offsetLeft + el.offsetWidth > grid.scrollLeft + grid.clientWidth) grid.scrollLeft = el.offsetLeft + el.offsetWidth - grid.clientWidth;
    if (cursor.row < 0) grid.scrollTop = 0;
    else if (cursor.row * ROW < grid.scrollTop) grid.scrollTop = cursor.row * ROW;
    else if (HEAD + (cursor.row + 1) * ROW > grid.scrollTop + grid.clientHeight) grid.scrollTop = HEAD + (cursor.row + 1) * ROW - grid.clientHeight;
  }, [cursor]);

  const id = useId();
  const first = Math.max(0, Math.floor((top - HEAD) / ROW) - MARGIN);
  const last = Math.min(rows.length, Math.ceil((top + height - HEAD) / ROW) + MARGIN);
  const drawn = Array.from({ length: last - first }, (_, i) => first + i);
  // The tab stop's row is always drawn, so focus never falls out of the grid.
  if (cursor.row >= 0 && (cursor.row < first || cursor.row >= last)) drawn.push(cursor.row);
  const active = pointed ?? pinned;

  const move = (event: KeyboardEvent) => {
    const page = Math.max(1, Math.floor((height - HEAD) / ROW));
    const { row, col } = cursor;
    const ctrl = event.ctrlKey || event.metaKey;
    // A modified key is the browser's or the reader's, but Ctrl or Meta with Home or End.
    if (event.altKey || event.shiftKey || (ctrl && event.key !== "Home" && event.key !== "End")) return;
    const to = {
      ArrowRight: { row, col: col + 1 },
      ArrowLeft: { row, col: col - 1 },
      ArrowDown: { row: row + 1, col },
      ArrowUp: { row: row - 1, col },
      PageDown: { row: row + page, col },
      PageUp: { row: row - page, col },
      Home: ctrl ? { row: 0, col } : { row, col: 0 },
      End: ctrl ? { row: rows.length - 1, col } : { row, col: columns.length },
    }[event.key];
    if (!to) return;
    event.preventDefault();
    focusing.current = true;
    setCursor({ row: Math.min(rows.length - 1, Math.max(-1, to.row)), col: Math.min(columns.length, Math.max(0, to.col)) });
  };
  // Focus anywhere in the grid makes its cell the tab stop, and a body row's focus keeps that row in the panel.
  const follow = (event: FocusEvent) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-col]");
    const line = cell?.closest<HTMLElement>("[data-row], [data-head]");
    if (!cell || !line) return;
    const at = { row: line.dataset.row === undefined ? -1 : Number(line.dataset.row), col: Number(cell.dataset.col) };
    setCursor((was) => (was.row === at.row && was.col === at.col ? was : at));
    if (at.row >= 0) {
      setPointed(undefined);
      setPinned(at.row);
    }
  };
  const toggle = (field: string) =>
    setOpened((was) => {
      const next = new Set(was);
      if (!next.delete(field)) next.add(field);
      return next;
    });
  const stop = (col: number) => (cursor.row === -1 && cursor.col === col ? 0 : -1);

  return (
    <div className="flex min-h-0 flex-1 gap-4" data-testid="rows-tab">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <label className="text-xs font-medium" htmlFor={`${id}-density`}>
            Density
          </label>
          <span className="flex w-48 flex-col">
            <input
              aria-valuetext={LEVELS[level]}
              className="accent-mc-ink-accent"
              id={`${id}-density`}
              max={2}
              min={0}
              step={1}
              type="range"
              value={level}
              onChange={(event) => setLevel(Number(event.target.value) as Level)}
            />
            <span aria-hidden="true" className="flex justify-between text-xs text-muted-foreground">
              {LEVELS.map((name, i) => (
                <span className={cn(i === level && "font-medium text-mc-ink-accent")} key={name}>
                  {name}
                </span>
              ))}
            </span>
          </span>
        </div>
        <div
          aria-colcount={columns.length + 1}
          aria-label={`${table.title} rows`}
          aria-rowcount={rows.length + 1}
          className="min-h-28 flex-1 overflow-auto rounded-md border border-mc-line text-xs"
          data-testid="rows-grid"
          ref={scroller}
          role="grid"
          style={{ scrollPaddingTop: HEAD, scrollPaddingLeft: PAPER }}
          onFocus={follow}
          onKeyDown={move}
          onMouseLeave={() => setPointed(undefined)}
          onScroll={measure}
        >
          <div aria-rowindex={1} className="sticky top-0 z-20 grid w-max min-w-full border-b border-mc-line bg-background" data-head="" role="row" style={{ gridTemplateColumns: template, height: HEAD }}>
            <span className={`sticky left-0 z-10 flex items-center bg-background px-2 font-medium ${FOCUS}`} data-col={0} role="columnheader" tabIndex={stop(0)}>
              Paper
            </span>
            {columns.map((column, i) => (
              <span className="flex min-w-0" key={column.field} role="columnheader">
                <Head col={i + 1} head={heads[i]} opened={opened.has(column.field)} tabIndex={stop(i + 1)} onPress={() => toggle(column.field)} />
              </span>
            ))}
          </div>
          <div className="relative grid w-max min-w-full" role="rowgroup" style={{ gridTemplateColumns: template, height: rows.length * ROW }}>
            {drawn.map((index) => (
              <GridRow
                columns={columns}
                currentId={frame.currentId}
                cursorCol={cursor.row === index ? cursor.col : undefined}
                entry={rows[index]}
                heads={heads}
                index={index}
                key={index}
                labels={labels}
                levels={levels}
                paper={name(rows[index].paperId)}
                pinned={index === pinned}
                setPinned={setPinned}
                setPointed={setPointed}
                template={template}
              />
            ))}
          </div>
        </div>
      </div>
      <section aria-label="Row values" aria-live="polite" className="min-h-0 w-72 shrink-0 overflow-auto" data-testid="row-panel" tabIndex={0}>
        <RowPanel columns={columns} currentId={frame.currentId} labels={labels} number={(active ?? 0) + 1} row={active === undefined ? undefined : rows[active].row} />
      </section>
    </div>
  );
}

/** A column's head: its name on one line, and a toggle that opens the column to full text; a name too long to show whole names itself on hover and focus. */
function Head({ head, opened, col, tabIndex, onPress }: { head: string; opened: boolean; col: number; tabIndex: number; onPress: () => void }) {
  const button = (
    <button
      aria-pressed={opened}
      className={cn(`h-full w-full min-w-0 cursor-pointer truncate whitespace-nowrap bg-transparent px-2 text-left font-medium ${FOCUS}`, opened && "bg-mc-tint-purple-fill text-mc-ink-accent")}
      data-col={col}
      tabIndex={tabIndex}
      type="button"
      onClick={onPress}
    >
      {head}
    </button>
  );
  return head.length > HEAD_CHARS ? <Tooltip label={head}>{button}</Tooltip> : button;
}

/** One row of the grid: its paper, then a cell per column at that column's level. Memoized, so a scroll or a move draws only the rows it touches. */
const GridRow = memo(function GridRow({
  entry,
  index,
  paper,
  columns,
  heads,
  levels,
  template,
  labels,
  currentId,
  pinned,
  cursorCol,
  setPinned,
  setPointed,
}: {
  entry: Entry;
  index: number;
  paper: string;
  columns: Column[];
  heads: string[];
  levels: Level[];
  template: string;
  labels: Map<string, string>;
  currentId: (vocabulary: string, id: string) => string;
  pinned: boolean;
  cursorCol: number | undefined;
  setPinned: (index: number) => void;
  setPointed: (index: number) => void;
}) {
  return (
    <div
      aria-rowindex={index + 2}
      aria-selected={pinned}
      className={cn("group absolute inset-x-0 grid cursor-pointer", pinned ? "bg-mc-tint-blue-fill" : "hover:bg-muted")}
      data-pinned={pinned}
      data-row={index}
      role="row"
      style={{ gridTemplateColumns: template, height: ROW, top: index * ROW }}
      onClick={() => setPinned(index)}
      onMouseEnter={() => setPointed(index)}
    >
      <span
        className={cn(`sticky left-0 z-10 truncate px-2 leading-5 ${FOCUS}`, pinned ? "bg-mc-tint-blue-fill" : "bg-background group-hover:bg-muted")}
        data-col={0}
        role="rowheader"
        tabIndex={cursorCol === 0 ? 0 : -1}
      >
        {paper}
      </span>
      {columns.map((column, i) => (
        <RowCell
          col={i + 1}
          column={column}
          currentId={currentId}
          head={heads[i]}
          key={column.field}
          labels={labels}
          level={levels[i]}
          row={entry.row}
          tabIndex={cursorCol === i + 1 ? 0 : -1}
          onPress={() => setPinned(index)}
        />
      ))}
    </div>
  );
});
