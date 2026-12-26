import { Menu } from "@metacensus/library-ui";
import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import type { ColumnKind } from "../../model/schemaColumns";
import { frameName } from "../../model/schemaFrames";
import { COLUMN_KINDS } from "./kinds";
import { tickClass } from "./TableCard";

/** The key to every strip: a swatch tick and a word for each column kind, and a hollow one for a column no shown paper filled. */
function StripKey() {
  const swatch = "inline-block w-[3px] align-bottom";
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

/**
 * The schema's legend, fixed at the viewport's bottom left: the schema's version and digest, which a run with several
 * schemas chooses from, and the strip key. It never takes the focus or the pointer from the tree around it, and rises
 * above the table drawer where one is open.
 */
export function SchemaLegend({ frames, frame, onSelect }: { frames: FrameRead[]; frame: FrameRead; onSelect: (sha256: string) => void }) {
  return (
    <aside
      aria-label="Legend"
      className={cn(
        "fixed bottom-4 left-4 z-20 flex max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-lg border border-mc-line bg-background px-3 py-2 text-xs text-mc-ink-secondary shadow-md",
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
          onSelectionChange={(ids) => {
            const next = ids.find((id) => id !== frame.sha256);
            if (next) onSelect(next);
          }}
          selected={[frame.sha256]}
          trigger={`Schema ${frameName(frame)}`}
          variant="text"
        />
      ) : (
        <p className="m-0 font-mono">Schema {frameName(frame)}</p>
      )}
      <StripKey />
    </aside>
  );
}
