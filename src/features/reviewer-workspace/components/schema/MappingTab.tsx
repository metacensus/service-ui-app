import { useMemo, useState } from "react";

import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import type { RecordTable } from "../../model/schemaRecords";
import { mappingOf, type MappingEntry } from "../../model/schemaMapping";
import { KindIcon } from "./kinds";

type EntryProps = {
  entry: MappingEntry;
  selected: boolean;
  onSelect: () => void;
  /** Drawn under a printed field it reads. */
  nested?: boolean;
};

/** One line of the list: its kind's icon and its name, a button that selects it. */
function Entry({ entry, selected, onSelect, nested }: EntryProps) {
  return (
    <li className={cn(nested && "ml-6")}>
      <button
        aria-pressed={selected}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-md border border-transparent bg-transparent px-2 py-1 text-left text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-mc-ink-accent",
          selected && "border-mc-line-accent bg-mc-tint-blue-fill"
        )}
        data-entry={entry.key}
        type="button"
        onClick={onSelect}
      >
        <KindIcon of={entry.kind} />
        <span className="truncate">{entry.name}</span>
      </button>
    </li>
  );
}

/**
 * An entity's fields as a list: each printed field with the fields that read
 * it under it, then the fields with no printed field, then the printed fields
 * no field reads. The right of the tab is left for the mapping's graph.
 */
export function MappingTab({ frame, table }: { frame: FrameRead; paperIds: ReadonlySet<string>; table: RecordTable }) {
  const mapping = useMemo(() => mappingOf(frame, table.name), [frame, table.name]);
  const [selected, setSelected] = useState<string | null>(null);
  const pick = (key: string) => setSelected(key === selected ? null : key);
  const item = (entry: MappingEntry, nested = false) => (
    <Entry entry={entry} key={entry.key} nested={nested} selected={selected === entry.key} onSelect={() => pick(entry.key)} />
  );

  if (mapping.printed.length + mapping.unprinted.length + mapping.unread.length === 0)
    return <p className="text-sm text-muted-foreground">This table holds no fields.</p>;

  return (
    <div className="grid grid-cols-1" data-testid="mapping-list">
      <ul className="grid content-start gap-0.5">
        {mapping.printed.map((printed) => (
          <li key={printed.key}>
            <ul className="grid gap-0.5">
              {item(printed)}
              {printed.readers.map((reader) => item(reader, true))}
            </ul>
          </li>
        ))}
        {mapping.unprinted.map((entry) => item(entry))}
        {mapping.unread.map((entry) => item(entry))}
      </ul>
    </div>
  );
}
