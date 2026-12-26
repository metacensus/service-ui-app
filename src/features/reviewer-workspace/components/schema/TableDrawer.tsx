import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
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
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)] overflow-hidden border-t border-mc-line bg-background shadow-lg [&_.mc-tab-panel:not([data-inert])]:flex [&_.mc-tab-panel]:col-span-full [&_.mc-tab-panel]:mx-4 [&_.mc-tab-panel]:mb-3 [&_.mc-tab-panel]:min-h-0 [&_.mc-tab-panel]:flex-col [&_.mc-tab-panel]:overflow-auto [&_.mc-tab-panel>*]:shrink-0",
        !expanded && "h-(--schema-drawer)"
      )}
      data-expanded={expanded ? "" : undefined}
      data-testid="table-drawer"
      style={expanded ? { top } : undefined}
    >
      <h2 className="col-start-1 truncate border-b border-mc-line px-4 py-2 text-base font-medium">
        {table.title} <span className="font-normal text-muted-foreground">· {rowsLabel(table.rows)}</span>
      </h2>
      <div className="col-start-3 row-start-1 flex items-center border-b border-mc-line px-2">
        <IconButton
          icon={expanded ? <Minimize2 className="mc-icon" /> : <Maximize2 className="mc-icon" />}
          label={`${expanded ? "Contract" : "Expand"} ${table.title}`}
          variant="text"
          onClick={() => setExpanded(!expanded)}
        />
        <IconButton icon={<CloseIcon />} label={`Close ${table.title}`} variant="text" onClick={onClose} />
      </div>
      {/* The tabs' list shares the header's line: the Tabs' own box drops out, so its list and panels are the drawer's grid items. */}
      <Tabs
        className="contents [&>.mc-tab-bar]:col-start-2 [&>.mc-tab-bar]:row-start-1"
        label={`${table.title} views`}
        panels={[
          {
            value: "mapping",
            label: "Mapping",
            preview: "Which printed wording each field reads, as a list and a graph",
            panel: <MappingTab frame={frame} paperIds={paperIds} runId={runId} table={table} topicId={topicId} />,
          },
          {
            value: "rows",
            label: "Rows",
            preview: "Every row the shown papers read for this table, a column per field",
            panel: <RowsTab frame={frame} paperIds={paperIds} table={table} tree={tree} />,
          },
        ]}
      />
    </aside>
  );
}
