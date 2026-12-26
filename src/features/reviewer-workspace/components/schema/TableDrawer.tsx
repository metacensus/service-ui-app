import { useEffect } from "react";
import { Tabs } from "@metacensus/library-ui";

import type { FrameRead } from "../../data/api-schema";
import { rowsLabel, type RecordTable } from "../../model/schemaRecords";
import { MappingTab } from "./MappingTab";
import { RowsTab } from "./RowsTab";

/**
 * A table's fields, docked at the bottom of the viewport and not modal, so the
 * tree stays usable above it; `SchemaTree` leaves room under the tree for it. It is a fixed share of the viewport's height with its own
 * scroll, and closes by its button or Escape.
 */
export function TableDrawer({
  frame,
  paperIds,
  table,
  topicId,
  runId,
  onClose,
}: {
  frame: FrameRead;
  paperIds: ReadonlySet<string>;
  table: RecordTable;
  topicId: string;
  runId: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      // An Escape a tooltip or dialog already handled is theirs.
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <aside
      aria-label={`${table.title} fields`}
      className="fixed inset-x-0 bottom-0 z-30 grid h-[45vh] grid-cols-[minmax(0,auto)_minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)] overflow-hidden border-t border-mc-line bg-background shadow-lg [&_.mc-tab-panel:not([data-inert])]:flex [&_.mc-tab-panel]:col-span-full [&_.mc-tab-panel]:mx-4 [&_.mc-tab-panel]:mb-3 [&_.mc-tab-panel]:min-h-0 [&_.mc-tab-panel]:flex-col [&_.mc-tab-panel]:overflow-auto [&_.mc-tab-panel>*]:shrink-0"
      data-testid="table-drawer"
    >
      <h2 className="col-start-1 truncate border-b border-mc-line px-4 py-2 text-base font-medium">
        {table.title} <span className="font-normal text-muted-foreground">· {rowsLabel(table.rows)}</span>
      </h2>
      <button
        aria-label={`Close ${table.title}`}
        className="col-start-3 row-start-1 cursor-pointer border-b border-mc-line bg-transparent px-4 text-lg leading-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-mc-ink-accent"
        type="button"
        onClick={onClose}
      >
        <span aria-hidden="true">×</span>
      </button>
      {/* The tabs' list shares the header's line: the Tabs' own box drops out, so its list and panels are the drawer's grid items. */}
      <Tabs
        className="contents [&>.mc-tab-bar]:col-start-2 [&>.mc-tab-bar]:row-start-1"
        label={`${table.title} views`}
        panels={[
          { value: "mapping", label: "Mapping", panel: <MappingTab frame={frame} paperIds={paperIds} runId={runId} table={table} topicId={topicId} /> },
          { value: "rows", label: "Rows", panel: <RowsTab frame={frame} paperIds={paperIds} table={table} /> },
        ]}
      />
    </aside>
  );
}
