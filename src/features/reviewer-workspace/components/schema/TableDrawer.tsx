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
export function TableDrawer({ frame, paperIds, table, onClose }: { frame: FrameRead; paperIds: ReadonlySet<string>; table: RecordTable; onClose: () => void }) {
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
      className="fixed inset-x-0 bottom-0 z-30 flex h-[45vh] flex-col overflow-hidden border-t border-mc-line bg-background shadow-lg"
      data-testid="table-drawer"
      style={{ paddingBottom: "var(--key-strip, 0px)" }}
    >
      <header className="flex items-center justify-between gap-4 border-b border-mc-line px-4 py-2">
        <h2 className="truncate text-base font-medium">
          {table.title} <span className="font-normal text-muted-foreground">· {rowsLabel(table.rows)}</span>
        </h2>
        <button
          aria-label={`Close ${table.title}`}
          className="cursor-pointer rounded-md bg-transparent px-2 py-1 text-lg leading-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-mc-ink-accent"
          type="button"
          onClick={onClose}
        >
          <span aria-hidden="true">×</span>
        </button>
      </header>
      {/* The tabs and the open panel fill the drawer's height, so a panel fits it and scrolls inside. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-3 [&>.mc-tabs]:flex [&>.mc-tabs]:min-h-0 [&>.mc-tabs]:flex-1 [&>.mc-tabs]:flex-col [&_.mc-tab-panel:not([data-inert])]:flex [&_.mc-tab-panel]:min-h-0 [&_.mc-tab-panel]:flex-1 [&_.mc-tab-panel]:flex-col [&_.mc-tab-panel]:overflow-auto [&_.mc-tab-panel>*]:shrink-0">
        <Tabs
          label={`${table.title} views`}
          panels={[
            { value: "mapping", label: "Mapping", panel: <MappingTab frame={frame} paperIds={paperIds} table={table} /> },
            { value: "rows", label: "Rows", panel: <RowsTab frame={frame} paperIds={paperIds} table={table} /> },
          ]}
        />
      </div>
    </aside>
  );
}
