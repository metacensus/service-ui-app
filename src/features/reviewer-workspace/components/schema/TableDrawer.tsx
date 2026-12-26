import { useEffect, useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { CloseIcon, IconButton, Tabs } from "@metacensus/library-ui";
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
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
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
      window.scrollTo({ top: scrolled, behavior: "instant" });
    };
  }, [header, expanded]);
  return expanded ? top : 0;
}

/**
 * A table's fields, docked at the bottom of the viewport and not modal, so the tree stays usable above it;
 * `SchemaTree` leaves room under the tree for it. It is the page's `--schema-drawer` tall with its own scroll, and
 * expands to the whole view below the page's `header` line. Escape contracts it, then closes it; its button closes it.
 * `tree` is the record tree `table` sits in.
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
  const top = useWholeView(header, expanded);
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
      className={cn("fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden border-t border-mc-line bg-background shadow-lg", !expanded && "h-(--schema-drawer)")}
      data-expanded={expanded ? "" : undefined}
      data-testid="table-drawer"
      style={expanded ? { top } : undefined}
    >
      {/* The bar takes its own height and the chosen panel the rest, its content scrolling inside it, in one column no
          wider than the drawer, so a wide panel scrolls sideways within it. Three things here
          assume Tabs' layout: the grid's rows its root's children, the bar then the panels; the chrome's `h-11` the bar's
          height; and its `max-w-[calc(100%-14rem)]` the tabs' width. library-ui#912's `start`, `end` and `fill` replace
          them in the bump that takes it. */}
      <Tabs
        className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] px-4 pb-3"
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
      {/* The chrome lies over the tab bar's line, on the hairline the bar runs to its end, clear of the tabs; after them, so Tab reaches the tabs first. */}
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
    </aside>
  );
}

/** A panel's content at the panel's height: a column that scrolls, whose child may fill it and scroll itself. */
function Scroll({ children }: { children: ReactNode }) {
  return <div className="flex h-full flex-col overflow-auto *:shrink-0">{children}</div>;
}
