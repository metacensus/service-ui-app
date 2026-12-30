import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { CloseIcon, IconButton, Tabs, Tooltip } from "@metacensus/library-ui";
import { Maximize2, Minimize2 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import { rowsLabel, type RecordTable, type RecordTree } from "../../model/schemaRecords";
import { MappingTab } from "./MappingTab";
import { RowsTab } from "./RowsTab";

/**
 * While `expanded`, holds the page's `header` line at the viewport's top, stops the page scrolling and returns the
 * viewport top the drawer takes: the line's bottom edge, which follows the line when it wraps. A scroll the reader did
 * not make, such as the tail of a smooth one already running, brings the line back to the top. Contracting, or
 * unmounting, puts the page's scroll and overflow back. Every scroll here is instant, over the page's smooth
 * scrolling, so the view changes at once.
 */
function useWholeView(header: RefObject<HTMLElement | null> | undefined, expanded: boolean) {
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    if (!expanded) return;
    const line = header?.current ?? null;
    const root = document.documentElement;
    const scrolled = window.scrollY;
    const { overflow, scrollbarGutter } = root.style;
    root.style.overflow = "hidden";
    // The page's scrollbar goes with its scroll; its gutter stays, so nothing shifts.
    root.style.scrollbarGutter = "stable";
    const measure = () => {
      if (!line) return setTop(0);
      if (Math.abs(line.getBoundingClientRect().top) > 0.5) line.scrollIntoView({ block: "start", behavior: "instant" });
      setTop(Math.max(line.getBoundingClientRect().bottom, 0));
    };
    measure();
    window.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    const resizing = line ? new ResizeObserver(measure) : null;
    if (line) resizing?.observe(line);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      resizing?.disconnect();
      root.style.overflow = overflow;
      root.style.scrollbarGutter = scrollbarGutter;
      window.scrollTo({ top: scrolled, behavior: "instant" });
    };
  }, [header, expanded]);
  return expanded ? top : 0;
}

/** The drawer's height as a fraction of the viewport: its default, its floor and the step a key moves it. */
const DEFAULT_FRACTION = 0.45;
const FLOOR_FRACTION = 0.15;
const KEY_STEP = 0.05;
/** Within this many pixels of the full height, the drawer is dragged all the way up. */
const POP_OUT_REACH = 16;

/** The attribute the page puts on the element declaring `--schema-drawer`, where the drawer sets its height. */
export const DRAWER_HOLDER = "data-schema-drawer-holder";

/**
 * A table's fields, docked at the bottom of the viewport and not modal, so the tree stays usable above it;
 * `SchemaTree` leaves room under the tree for it. It is the page's `--schema-drawer` tall with its own scroll, and
 * expands to the whole view below the page's `header` line. A handle on its top edge, the divider, drags it between a
 * floor and the full view, and the arrow keys move it; dragged all the way up, or expanded by its button, it is the
 * whole view with the handle at the top, and dragging the handle down brings the page back. Escape contracts it, then
 * closes it; its button closes it. `tree` is the record tree `table` sits in.
 */
export function TableDrawer({
  frame,
  paperIds,
  tree,
  table,
  header,
  topicId,
  runId,
  onClose,
}: {
  frame: FrameRead;
  paperIds: ReadonlySet<string>;
  tree: RecordTree;
  table: RecordTable;
  header?: RefObject<HTMLElement | null>;
  topicId: string;
  runId: string;
  onClose: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [fraction, setFraction] = useState(DEFAULT_FRACTION);
  const drawer = useRef<HTMLElement>(null);
  const top = useWholeView(header, expanded);
  // The height is held once, as the page's `--schema-drawer`, which the tree's room and the legend's lift read; the
  // drawer sets it where the page declares it.
  useLayoutEffect(() => {
    const holder = drawer.current?.closest<HTMLElement>(`[${DRAWER_HOLDER}]`);
    holder?.style.setProperty("--schema-drawer", `${fraction * 100}vh`);
    return () => void holder?.style.removeProperty("--schema-drawer");
  }, [fraction]);
  /** The tallest the drawer goes: the viewport below the page's header line. */
  const reach = () => window.innerHeight - (header?.current?.offsetHeight ?? 0);
  /** Sets the drawer to a height in pixels, or to the whole view when that is within reach of it. */
  const resize = (height: number) => {
    if (height >= reach() - POP_OUT_REACH) return setExpanded(true);
    setExpanded(false);
    setFraction(Math.min(Math.max(height / window.innerHeight, FLOOR_FRACTION), 1));
  };
  const drag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.buttons === 1 && event.currentTarget.hasPointerCapture(event.pointerId)) resize(window.innerHeight - event.clientY);
  };
  const nudge = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP };
    if (event.key === "End") setExpanded(true);
    else if (event.key === "Home") resize(FLOOR_FRACTION * window.innerHeight);
    else if (event.key in steps) resize((expanded ? reach() : fraction * window.innerHeight) + steps[event.key] * window.innerHeight);
    else return;
    event.preventDefault();
  };
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      // An Escape a tooltip or dialog already handled is theirs.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (expanded) setExpanded(false);
      else onClose();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [expanded, onClose]);

  return (
    <aside
      aria-label={`${table.title} fields`}
      className={cn("fixed inset-x-0 bottom-0 z-30 flex flex-col border-t border-mc-line bg-background shadow-lg", !expanded && "h-(--schema-drawer)")}
      ref={drawer}
      data-expanded={expanded ? "" : undefined}
      data-testid="table-drawer"
      style={expanded ? { top } : undefined}
    >
      <Tooltip label={`Resize ${table.title} fields`}>
        <div
          aria-label={`Resize ${table.title} fields`}
          aria-orientation="vertical"
          aria-valuemax={100}
          aria-valuemin={Math.round(FLOOR_FRACTION * 100)}
          aria-valuenow={expanded ? 100 : Math.round(fraction * 100)}
          aria-valuetext={expanded ? "Full page" : `${Math.round(fraction * 100)}% of the view`}
          className="group absolute inset-x-0 -top-2.5 flex h-2.5 cursor-row-resize touch-none items-center justify-center outline-none"
          data-testid="drawer-handle"
          role="slider"
          tabIndex={0}
          onKeyDown={nudge}
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={drag}
        >
          <span aria-hidden className="h-1 w-12 rounded-full bg-muted-foreground/60 group-hover:bg-muted-foreground group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2" />
        </div>
      </Tooltip>
      {/* The handle lies above the divider, over the page, so no tab or button sits under it and it takes none of the content's room; the content clips inside this wrapper, which leaves the handle whole. */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <Tabs
          className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] px-4 pb-16"
          label={`${table.title} views`}
          panels={[
            {
              value: "mapping",
              label: "Mapping",
              preview: "Which printed wording each field reads, as a list and a graph",
              panel: <Scroll><MappingTab frame={frame} paperIds={paperIds} runId={runId} table={table} topicId={topicId} /></Scroll>,
            },
            {
              value: "rows",
              label: "Rows",
              preview: "Every row the shown papers read for this table, a column per field",
              panel: <Scroll><RowsTab frame={frame} paperIds={paperIds} table={table} tree={tree} /></Scroll>,
            },
          ]}
        />
        {/* The chrome lies over the tab bar's line, clear of the tabs and after them, so Tab reaches the tabs first; its `h-11` is the bar's height and its `max-w-[calc(100%-14rem)]` the tabs' width, which library-ui#912's `start`, `end` and `fill` replace, as they do the grid rows that take Tabs' bar then panels. */}
        <div className="absolute end-4 top-0 z-10 flex h-11 max-w-[calc(100%-14rem)] items-center gap-1">
          <h2 className="min-w-0 truncate pe-1 text-base font-medium">
            {table.title} <span className="font-normal text-muted-foreground">· {rowsLabel(table.rows)}</span>
          </h2>
          <IconButton
            icon={expanded ? <Minimize2 className="mc-icon" /> : <Maximize2 className="mc-icon" />}
            label={`${expanded ? "Contract" : "Expand"} ${table.title}`}
            variant="text"
            onClick={() => setExpanded(!expanded)}
          />
          <IconButton icon={<CloseIcon />} label={`Close ${table.title}`} variant="text" onClick={onClose} />
        </div>
      </div>
    </aside>
  );
}

/** A panel's content at the panel's height: a column that scrolls, whose child may fill it and scroll itself. */
function Scroll({ children }: { children: ReactNode }) {
  return <div className="flex h-full flex-col overflow-auto *:shrink-0">{children}</div>;
}
