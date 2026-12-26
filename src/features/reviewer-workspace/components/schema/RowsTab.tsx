import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { useParams } from "@tanstack/react-router";
import { Button, Checkbox, Chip, counted, Field, Label, Popover, Select, Tooltip } from "@metacensus/library-ui";
import { ArrowDown, ArrowUp, Funnel } from "lucide-react";

import { byPaperName, useTopicPapers } from "@/features/papers";
import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import { columnId, type Column } from "../../model/schemaColumns";
import { labelsOf, rowFor, rowsOfEntity, type TableRow } from "../../model/schemaMarks";
import { ancestorsOf, rowsLabel, type RecordTable, type RecordTree } from "../../model/schemaRecords";
import { HEAD_CHARS, headsOf, LEVELS, SLOT, trackOf, type Level } from "../../model/schemaRows";
import { dropColumns, linesOf, nameOf, PAPER, readTable, type Direction, type Filter, type Line, type ReadTable, type Removed, type Tools } from "../../model/schemaTable";
import { choiceLabel, ColumnPanel } from "./ColumnPanel";
import { FOCUS, RowCell } from "./RowCell";
import { RowPanel } from "./RowPanel";

/** A line's height, which every row and group head shares at every level, so the window is found by arithmetic. */
const ROW = 20;
/** The heads' line's height; the band of tables' names above it, while parent tables are included, is a line's. */
const HEAD = 32;
/** Lines drawn beyond the ones in view, on each side. */
const MARGIN = 10;
/** The paper column's track, which stays in view as the grid scrolls sideways. */
const PAPER_TRACK = "10rem";

/** The grid's one tab stop: a line, -1 for the head, and a column, 0 for the paper; in the head, `slot` is the column's sort-and-filter button. */
type Cursor = { row: number; col: number; slot?: boolean };
const startOf = (columns: readonly Column[]): Cursor => ({ row: 0, col: columns.length > 0 ? 1 : 0 });
const isGroup = (line: Line | undefined): line is Extract<Line, { group: unknown }> => line !== undefined && "group" in line;

/** A table's rows as a grid, or the words for none. Each row is joined up its parent tables in `tree`, which the grid shows while they are included. */
export function RowsTab({ frame, paperIds, tree, table }: { frame: FrameRead; paperIds: ReadonlySet<string>; tree: RecordTree; table: RecordTable }) {
  const ancestors = useMemo(() => ancestorsOf(tree, table.name), [tree, table.name]);
  const rows = useMemo(() => rowsOfEntity(frame.results, paperIds, table.name, ancestors.map((ancestor) => ancestor.name)), [frame.results, paperIds, table.name, ancestors]);
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{rowsLabel(0)}</p>;
  return <RowsGrid ancestors={ancestors} frame={frame} rows={rows} table={table} />;
}

/** What turning the parent tables off removed, in words: "Removed 2 filters, the sort and the grouping on parent tables' columns." */
function removedText({ filters, sort, groupBy }: Removed): string | undefined {
  const parts = [...(filters > 0 ? [counted(filters, "filter")] : []), ...(sort ? ["the sort"] : []), ...(groupBy ? ["the grouping"] : [])];
  if (parts.length === 0) return undefined;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return `Removed ${list} on parent tables' columns.`;
}

/**
 * A table's rows as a grid, one line each, only the lines in view and a margin
 * drawn, under a bar holding a density dial that sets what every cell draws and
 * the rows' grouping; a column opened from its head draws its full text
 * whatever the dial says. Each head's slot sorts and filters its column, each
 * filter in force a token that removes it. Including the parent tables adds
 * their columns after the table's own, nearest first, under a band naming each
 * table; turning them off removes what the tools held on them, and says so.
 * The values of the row pointed at, or the one last focused or pressed, show
 * in a panel beside it.
 */
function RowsGrid({ frame, rows, table, ancestors }: { frame: FrameRead; rows: TableRow[]; table: RecordTable; ancestors: RecordTable[] }) {
  const [joined, setJoined] = useState(false);
  const tables = useMemo(() => (joined ? [table, ...ancestors] : [table]), [joined, table, ancestors]);
  const columns = useMemo(() => tables.flatMap((each) => each.columns), [tables]);
  const titles = useMemo(() => new Map(tables.map((each) => [each.name, each.title])), [tables]);
  const labels = useMemo(() => labelsOf(frame.groups), [frame.groups]);
  const heads = useMemo(() => headsOf(columns), [columns]);
  const { topicId } = useParams({ strict: false }) as { topicId: string };
  const { name } = useTopicPapers(topicId);
  const [level, setLevel] = useState<Level>(0);
  // Columns opened to full text, by `columnId`; a parent table's stay opened while it is off.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const ids = useMemo(() => columns.map(columnId), [columns]);
  const levels = useMemo(() => ids.map((key) => (opened.has(key) ? 2 : level)), [ids, opened, level]);
  const template = [PAPER_TRACK, ...columns.map((column, i) => trackOf(column, heads[i], levels[i]))].join(" ");
  // While joined, each table's first column draws a rule before it.
  const ruled = useMemo(() => columns.map((column, i) => joined && (i === 0 || columns[i - 1].table !== column.table)), [columns, joined]);
  const head = joined ? HEAD + ROW : HEAD;

  // The tools: one column's sort, the grouping, and a filter per column, keyed by `columnId` and `PAPER`.
  const [sort, setSort] = useState<Tools["sort"]>();
  const [groupBy, setGroupBy] = useState<string>();
  const [filters, setFilters] = useState<ReadonlyMap<string, Filter>>(new Map());
  // What turning the parent tables off removed, said until the tools change again.
  const [removed, setRemoved] = useState<{ text: string; tools: Tools }>();
  const said = removed && removed.tools.sort === sort && removed.tools.groupBy === groupBy && removed.tools.filters === filters ? removed.text : "";
  // A column's name outside its head: its table's name and its head while joined, its head alone while not.
  const headOf = useMemo(
    () => new Map([[PAPER, "Paper"], ...ids.map((key, i) => [key, joined ? `${titles.get(columns[i].table)} · ${heads[i]}` : heads[i]] as const)]),
    [ids, heads, joined, titles, columns]
  );
  const names = useMemo(() => ids.map((key) => headOf.get(key)!), [ids, headOf]);
  const papers = useMemo(() => [...new Set(rows.map((entry) => entry.paperId))].map((id) => ({ id, name: name(id) })).sort(byPaperName), [rows, name]);
  const read = useMemo(() => readTable(rows, columns, { labels, currentId: frame.currentId, papers }), [rows, columns, labels, frame.currentId, papers]);
  const { lines, shown } = useMemo(() => linesOf(read, { sort, groupBy, filters }), [read, sort, groupBy, filters]);
  const groupings = [{ id: PAPER, head: "Paper" }, ...columns.flatMap((column, i) => (column.kind === "term" ? [{ id: ids[i], head: headOf.get(ids[i])! }] : []))];
  const join = (on: boolean) => {
    setJoined(on);
    setRemoved(undefined);
    if (on) return;
    const parents = new Set(ancestors.flatMap((ancestor) => ancestor.columns.map(columnId)));
    const dropped = dropColumns({ sort, groupBy, filters }, parents);
    const text = removedText(dropped.removed);
    if (!text) return;
    setSort(dropped.tools.sort);
    setGroupBy(dropped.tools.groupBy);
    setFilters(dropped.tools.filters);
    setRemoved({ text, tools: dropped.tools });
  };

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
  // Other lines, as when the shown papers or the tools change, leave nothing pointed at or kept, and the tab stop within the lines.
  useEffect(() => {
    setPointed(undefined);
    setPinned(undefined);
    setCursor((was) => (was.row < lines.length ? was : { row: lines.length - 1, col: was.col }));
  }, [lines]);
  // Fewer columns, as when the parent tables go, keep the tab stop within them.
  useEffect(() => setCursor((was) => (was.col <= columns.length ? was : { ...was, col: columns.length })), [columns.length]);
  // A key move focuses the stop it reached once that stop is drawn, and scrolls the grid alone by the least that shows it clear of the sticky head and paper column.
  useLayoutEffect(() => {
    const grid = scroller.current;
    if (!focusing.current || !grid) return;
    focusing.current = false;
    const group = isGroup(lines[cursor.row]);
    const selector =
      cursor.row < 0
        ? `[data-head] ${cursor.slot ? `[data-slot="${cursor.col}"]` : `[data-col="${cursor.col}"]`}`
        : `[data-line="${cursor.row}"] ${group ? "[role=rowheader]" : `[data-col="${cursor.col}"]`}`;
    const el = grid.querySelector<HTMLElement>(selector);
    if (!el) return;
    el.focus({ preventScroll: true });
    const paper = grid.querySelector<HTMLElement>("[data-head] > :first-child")!.offsetWidth;
    if (cursor.col === 0 || group) grid.scrollLeft = 0;
    else if (el.offsetLeft - paper < grid.scrollLeft) grid.scrollLeft = el.offsetLeft - paper;
    else if (el.offsetLeft + el.offsetWidth > grid.scrollLeft + grid.clientWidth) grid.scrollLeft = el.offsetLeft + el.offsetWidth - grid.clientWidth;
    if (cursor.row < 0) grid.scrollTop = 0;
    else if (cursor.row * ROW < grid.scrollTop) grid.scrollTop = cursor.row * ROW;
    else if (head + (cursor.row + 1) * ROW > grid.scrollTop + grid.clientHeight) grid.scrollTop = head + (cursor.row + 1) * ROW - grid.clientHeight;
  }, [cursor, lines, head]);
  /** Puts focus back on the grid's tab stop, as when the control that held it goes. */
  const refocus = () => {
    focusing.current = true;
    setCursor((was) => ({ ...was }));
  };

  const id = useId();
  const first = Math.max(0, Math.floor((top - head) / ROW) - MARGIN);
  const last = Math.min(lines.length, Math.ceil((top + height - head) / ROW) + MARGIN);
  const drawn = Array.from({ length: last - first }, (_, i) => first + i);
  // The tab stop's line is always drawn, so focus never falls out of the grid.
  if (cursor.row >= 0 && cursor.row < lines.length && (cursor.row < first || cursor.row >= last)) drawn.push(cursor.row);
  const activeLine = pointed ?? pinned;
  const activeEntry = activeLine === undefined ? undefined : lines[activeLine];
  const active = activeEntry && !isGroup(activeEntry) ? activeEntry.row : undefined;

  const move = (event: KeyboardEvent) => {
    // A panel's keys bubble here through React though it portals out of the grid; they are the panel's.
    if (!event.currentTarget.contains(event.target as Node)) return;
    const page = Math.max(1, Math.floor((height - head) / ROW));
    const { row, col } = cursor;
    const ctrl = event.ctrlKey || event.metaKey;
    // A modified key is the browser's or the reader's, but Ctrl or Meta with Home or End.
    if (event.altKey || event.shiftKey || (ctrl && event.key !== "Home" && event.key !== "End")) return;
    const sideways = ["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key) && !ctrl;
    // A group head is one stop across the row; it keeps the column for the rows above and below it.
    if (sideways && isGroup(lines[row])) return event.preventDefault();
    let to: Cursor | undefined;
    if (sideways && row === -1) {
      // The head holds two stops a column: its name, then its slot.
      const stops = (columns.length + 1) * 2;
      const at = col * 2 + (cursor.slot ? 1 : 0);
      const next = Math.min(stops - 1, Math.max(0, { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: stops - 1 }[event.key]!));
      to = { row, col: Math.floor(next / 2), slot: next % 2 === 1 };
    } else {
      to = {
        ArrowRight: { row, col: col + 1 },
        ArrowLeft: { row, col: col - 1 },
        ArrowDown: { row: row + 1, col },
        ArrowUp: { row: row - 1, col },
        PageDown: { row: row + page, col },
        PageUp: { row: row - page, col },
        Home: ctrl ? { row: 0, col } : { row, col: 0 },
        End: ctrl ? { row: lines.length - 1, col } : { row, col: columns.length },
      }[event.key];
    }
    if (!to) return;
    event.preventDefault();
    focusing.current = true;
    setCursor({ row: Math.min(lines.length - 1, Math.max(-1, to.row)), col: Math.min(columns.length, Math.max(0, to.col)), slot: to.row === -1 && to.slot });
  };
  // Focus anywhere in the grid makes its stop the tab stop, and a row's focus keeps that row in the panel.
  const follow = (event: FocusEvent) => {
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target)) return;
    const line = target.closest<HTMLElement>("[data-line], [data-head]");
    if (!line) return;
    if (line.dataset.head !== undefined) {
      const slot = target.closest<HTMLElement>("[data-slot]");
      const name = target.closest<HTMLElement>("[data-col]");
      if (!slot && !name) return;
      const at = { row: -1, col: Number(slot ? slot.dataset.slot : name!.dataset.col), slot: Boolean(slot) };
      setCursor((was) => (was.row === at.row && was.col === at.col && Boolean(was.slot) === at.slot ? was : at));
      return;
    }
    const row = Number(line.dataset.line);
    if (line.dataset.group !== undefined) return setCursor((was) => (was.row === row ? was : { row, col: was.col }));
    const cell = target.closest<HTMLElement>("[data-col]");
    if (!cell) return;
    const at = { row, col: Number(cell.dataset.col) };
    setCursor((was) => (was.row === at.row && was.col === at.col && !was.slot ? was : at));
    setPointed(undefined);
    setPinned(row);
  };
  const toggle = (key: string) =>
    setOpened((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const stop = (col: number, slot = false) => (cursor.row === -1 && cursor.col === col && Boolean(cursor.slot) === slot ? 0 : -1);
  const setFilter = (column: string, filter: Filter | undefined) =>
    setFilters((was) => {
      const next = new Map(was);
      if (filter) next.set(column, filter);
      else next.delete(column);
      return next;
    });
  const clear = () => {
    setFilters(new Map());
    refocus();
  };
  const slot = (column: string, col: number) => (
    <Slot
      col={col}
      column={column}
      filter={filters.get(column)}
      filters={filters}
      head={headOf.get(column)!}
      read={read}
      sort={sort?.column === column ? sort.direction : undefined}
      tabIndex={stop(col, true)}
      onFilter={(filter) => setFilter(column, filter)}
      onSort={(direction) => setSort(direction && { column, direction })}
    />
  );
  const ariaSort = (column: string) => (sort?.column === column ? sort.direction : undefined);

  return (
    <div className="flex min-h-0 flex-1 gap-4" data-testid="rows-tab">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <span className="flex items-center gap-3">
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
          </span>
          <Field className="flex-row items-center gap-2">
            <Label className="text-xs" htmlFor={`${id}-group`}>
              Group rows
            </Label>
            <Select id={`${id}-group`} value={groupBy ?? ""} onChange={(event) => setGroupBy(event.target.value || undefined)}>
              <option value="">None</option>
              {groupings.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.head}
                </option>
              ))}
            </Select>
          </Field>
          {ancestors.length > 0 && (
            <span className="flex items-center gap-3">
              <Checkbox checked={joined} className="text-xs" label="Include parent tables" onChange={(event) => join(event.target.checked)} />
              <span className="text-xs text-muted-foreground" role="status">
                {said}
              </span>
            </span>
          )}
          {filters.size > 0 && (
            <span className="ml-auto text-xs text-muted-foreground" data-testid="rows-shown">
              Showing {shown.toLocaleString("en-US")} of {rowsLabel(rows.length)}
            </span>
          )}
        </div>
        {filters.size > 0 && (
          <div aria-label="Filters" className="flex flex-wrap items-center gap-2 text-xs" role="group">
            <span aria-hidden="true" className="font-medium">
              Filters
            </span>
            {[...filters].map(([column, filter]) => (
              <Chip
                key={column}
                removeLabel="Remove filter"
                onRemove={() => {
                  if (filters.size === 1) refocus();
                  setFilter(column, undefined);
                }}
              >
                {headOf.get(column)}: {[...filter.marks.map(choiceLabel), ...filter.values.map((value) => nameOf(read, column, value))].join(" or ")}
              </Chip>
            ))}
            {filters.size > 1 && (
              <Button size="compact" variant="text" onClick={clear}>
                Clear all
              </Button>
            )}
          </div>
        )}
        <div
          aria-colcount={columns.length + 1}
          aria-label={`${table.title} rows`}
          aria-rowcount={lines.length + 1}
          className={cn("overflow-auto rounded-md border border-mc-line text-xs", lines.length > 0 ? "min-h-28 flex-1" : "flex-none")}
          data-testid="rows-grid"
          ref={scroller}
          role="grid"
          style={{ scrollPaddingTop: head, scrollPaddingLeft: PAPER_TRACK }}
          onFocus={follow}
          onKeyDown={move}
          onMouseLeave={() => setPointed(undefined)}
          onScroll={measure}
        >
          {joined && (
            <div aria-hidden="true" className="sticky top-0 z-20 grid w-max min-w-full bg-background font-medium text-muted-foreground" data-band="" style={{ gridTemplateColumns: template, height: ROW }}>
              <span className="sticky left-0 z-10 bg-background" />
              {tables.map((each) => (
                <span className="truncate border-l border-mc-line px-2 leading-5" key={each.name} style={{ gridColumn: `span ${each.columns.length}` }}>
                  {each.title}
                </span>
              ))}
            </div>
          )}
          <div aria-rowindex={1} className="sticky z-20 grid w-max min-w-full border-b border-mc-line bg-background" data-head="" role="row" style={{ gridTemplateColumns: template, height: HEAD, top: joined ? ROW : 0 }}>
            <span aria-sort={ariaSort(PAPER)} className="sticky left-0 z-10 flex min-w-0 bg-background" role="columnheader">
              <span className={`flex min-w-0 flex-1 items-center px-2 font-medium ${FOCUS}`} data-col={0} tabIndex={stop(0)}>
                Paper
              </span>
              {slot(PAPER, 0)}
            </span>
            {columns.map((column, i) => (
              <span aria-sort={ariaSort(ids[i])} className={cn("flex min-w-0", ruled[i] && "border-l border-mc-line")} key={ids[i]} role="columnheader">
                {joined && <span className="sr-only">{titles.get(column.table)}, </span>}
                <Head col={i + 1} head={heads[i]} opened={opened.has(ids[i])} tabIndex={stop(i + 1)} onPress={() => toggle(ids[i])} />
                {slot(ids[i], i + 1)}
              </span>
            ))}
          </div>
          <div className="relative grid w-max min-w-full" role="rowgroup" style={{ gridTemplateColumns: template, height: lines.length * ROW }}>
            {drawn.map((index) => {
              const line = lines[index];
              if (isGroup(line))
                return (
                  <GroupHead
                    colspan={columns.length + 1}
                    count={line.rows}
                    index={index}
                    key={index}
                    label={line.group === undefined ? "No value" : nameOf(read, groupBy!, line.group)}
                    tabIndex={cursor.row === index ? 0 : -1}
                  />
                );
              return (
                <GridRow
                  columns={columns}
                  currentId={frame.currentId}
                  cursorCol={cursor.row === index ? cursor.col : undefined}
                  entry={rows[line.row]}
                  names={names}
                  ids={ids}
                  index={index}
                  key={index}
                  labels={labels}
                  levels={levels}
                  paper={name(rows[line.row].paperId)}
                  pinned={index === pinned}
                  ruled={ruled}
                  setPinned={setPinned}
                  setPointed={setPointed}
                  template={template}
                />
              );
            })}
          </div>
        </div>
        {lines.length === 0 && (
          <div className="flex flex-col items-start gap-2 text-sm">
            <p className="text-muted-foreground">No row matches these filters.</p>
            <Button size="compact" variant="secondary" onClick={clear}>
              Clear filters
            </Button>
          </div>
        )}
      </div>
      <section aria-label="Row values" aria-live="polite" className="min-h-0 w-72 shrink-0 overflow-auto" data-testid="row-panel" tabIndex={0}>
        <RowPanel columns={table.columns} currentId={frame.currentId} labels={labels} number={(active ?? 0) + 1} row={active === undefined ? undefined : rows[active].row} />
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

type SlotProps = {
  read: ReadTable;
  column: string;
  head: string;
  col: number;
  tabIndex: number;
  sort: Direction | undefined;
  filter: Filter | undefined;
  filters: Tools["filters"];
  onSort: (direction: Direction | undefined) => void;
  onFilter: (filter: Filter | undefined) => void;
};

/**
 * A head's sort-and-filter button: the sort's arrow while its column is
 * sorted, and a funnel, muted, or filled in the accent while it is filtered.
 * It opens the column's panel.
 */
function Slot({ read, column, head, col, tabIndex, sort, filter, filters, onSort, onFilter }: SlotProps) {
  const Arrow = sort === "descending" ? ArrowDown : ArrowUp;
  const opener = (
    <button
      aria-label={`Sort and filter ${head}`}
      className={`flex h-full shrink-0 cursor-pointer items-center justify-center gap-0.5 bg-transparent ${FOCUS}`}
      data-slot={col}
      style={{ width: SLOT }}
      tabIndex={tabIndex}
      type="button"
    >
      {sort && <Arrow aria-hidden="true" className="size-3 text-mc-ink-accent" />}
      <Funnel aria-hidden="true" className={cn("size-3", filter ? "fill-current text-mc-ink-accent" : "text-muted-foreground")} />
    </button>
  );
  return (
    <Popover align="end" label={head} opener={opener}>
      <ColumnPanel column={column} filters={filters} sort={sort} table={read} onFilter={onFilter} onSort={onSort} />
    </Popover>
  );
}

/** A group's head: one line across every column, its label kept in view as the grid scrolls sideways, and how many rows are under it. */
function GroupHead({ index, label, count, colspan, tabIndex }: { index: number; label: string; count: number; colspan: number; tabIndex: number }) {
  return (
    <div aria-rowindex={index + 2} className="absolute inset-x-0 flex border-b border-mc-line bg-muted" data-group="" data-line={index} role="row" style={{ height: ROW, top: index * ROW }}>
      <span aria-colspan={colspan} className={`sticky left-0 truncate px-2 font-medium leading-5 ${FOCUS}`} role="rowheader" tabIndex={tabIndex}>
        {label} <span className="font-normal text-muted-foreground">· {rowsLabel(count)}</span>
      </span>
    </div>
  );
}

/** One row of the grid: its paper, then a cell per column at that column's level. Memoized, so a scroll or a move draws only the rows it touches. */
const GridRow = memo(function GridRow({
  entry,
  index,
  paper,
  columns,
  names,
  ids,
  levels,
  ruled,
  template,
  labels,
  currentId,
  pinned,
  cursorCol,
  setPinned,
  setPointed,
}: {
  entry: TableRow;
  index: number;
  paper: string;
  columns: Column[];
  names: string[];
  ids: string[];
  levels: Level[];
  ruled: boolean[];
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
      data-line={index}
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
          head={names[i]}
          key={ids[i]}
          labels={labels}
          level={levels[i]}
          row={rowFor(entry, column)}
          ruled={ruled[i]}
          tabIndex={cursorCol === i + 1 ? 0 : -1}
          onPress={() => setPinned(index)}
        />
      ))}
    </div>
  );
});
