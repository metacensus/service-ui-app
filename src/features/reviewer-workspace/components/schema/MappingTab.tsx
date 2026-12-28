import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { counted, Preview } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import { vocabulariesQuery } from "@/features/extraction";
import { useRun, type FrameRead } from "../../data/api-schema";
import type { RecordTable } from "../../model/schemaRecords";
import { mappingGraphOf, mappingOf, type MappingEntry } from "../../model/schemaMapping";
import { MappingGraph } from "./MappingGraph";
import { Details, KINDS, type Kind, type Mark } from "./kinds";

type EntryProps = {
  entry: MappingEntry;
  /** The mark it wears where that is not its kind's own. */
  mark?: Kind | Mark;
  /** For a printed field, the fields that read it. */
  readers?: MappingEntry[];
  selected: boolean;
  onSelect: () => void;
  onPoint: (on: boolean) => void;
  /** Drawn under a printed field it reads. */
  nested?: boolean;
};

/** One line of the list: a button that selects it, holding its kind's icon and its name, and previewing both, and for a printed field the fields that read it. */
function Entry({ entry, mark, readers, selected, onSelect, onPoint, nested }: EntryProps) {
  const of = mark ?? entry.kind;
  const { Icon, className } = KINDS[of];
  return (
    <li
      className={cn(
        "flex items-center rounded-md px-2 py-1 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-mc-ink-accent",
        selected && "ring-2 ring-inset ring-mc-ink-accent",
        nested && "ml-6"
      )}
      onPointerEnter={() => onPoint(true)}
      onPointerLeave={() => onPoint(false)}
    >
      <Preview
        details={
          <Details name={entry.name} of={of}>
            {readers && (
              <span className="text-xs">
                {readers.length === 0 ? "No field reads it." : `Read by ${counted(readers.length, "field")}: ${readers.map((reader) => reader.name).join(", ")}`}
              </span>
            )}
          </Details>
        }
      >
        <button
          aria-pressed={selected}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 bg-transparent p-0 text-left focus-visible:outline-hidden"
          data-entry={entry.key}
          type="button"
          onBlur={() => onPoint(false)}
          onClick={onSelect}
          onFocus={() => onPoint(true)}
        >
          <Icon className={`shrink-0 ${className}`} />
          <span className="block truncate">{entry.name}</span>
        </button>
      </Preview>
    </li>
  );
}

/** A list entry's key in the highlight: a field is itself, a printed field its wordings. */
const keyOf = (entry: MappingEntry) => `${entry.kind === "field" ? "f" : "p"}:${entry.key}`;

/**
 * An entity's fields as a list: each printed field with the fields that read
 * it under it, then the fields with no printed field, then the printed fields
 * no field reads; and, beside it, the graph of the wordings, fields and values
 * read, with the fields copied or computed as bands below. The list and the graph share one selection, which a click sets, and
 * one pointed item, which hover or focus sets. The graph's values read through
 * the run's vocabularies, the one read every reader of them shares.
 */
export function MappingTab({ frame, paperIds, table, topicId, runId }: { frame: FrameRead; paperIds: ReadonlySet<string>; table: RecordTable; topicId: string; runId: string }) {
  const vocabularies = useQuery(vocabulariesQuery(topicId, runId)).data;
  const engineVersion = useRun(topicId, runId)?.engine?.version;
  const mapping = useMemo(() => mappingOf(frame, table.name), [frame, table.name]);
  const graph = useMemo(() => mappingGraphOf(frame, table.name, paperIds, { vocabularies, engineVersion }), [frame, table.name, paperIds, vocabularies, engineVersion]);
  const [selected, setSelected] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  // Leaving clears the point only where it still names the item left.
  const point = (key: string, on: boolean) => setPointed((now) => (on ? key : now === key ? null : now));
  const pick = (key: string) => setSelected((now) => (key === now ? null : key));
  const item = (entry: MappingEntry, { nested = false, mark, readers }: { nested?: boolean; mark?: Kind | Mark; readers?: MappingEntry[] } = {}) => {
    const key = keyOf(entry);
    return <Entry entry={entry} key={entry.key} mark={mark} nested={nested} readers={readers} selected={selected === key} onPoint={(on) => point(key, on)} onSelect={() => pick(key)} />;
  };

  if (mapping.printed.length + mapping.unprinted.length + mapping.unread.length === 0)
    return <p className="text-sm text-muted-foreground">This table holds no fields.</p>;

  return (
    <div className="grid grid-cols-[minmax(11rem,18rem)_minmax(0,1fr)] items-start gap-6">
      <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-0.5">
        {mapping.printed.map((printed) => (
          <li key={printed.key}>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
              {item(printed, { readers: printed.readers })}
              {printed.readers.map((reader) => item(reader, { nested: true }))}
            </ul>
          </li>
        ))}
        {mapping.unprinted.map((entry) => item(entry))}
        {mapping.unread.map((entry) => item(entry, { mark: "printed", readers: [] }))}
      </ul>
      <div className="overflow-x-auto">
        {graph.links.length === 0 && graph.bands.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="mapping-graph-empty">
            No printed wording was read into a field in the shown papers.
          </p>
        ) : (
          <MappingGraph graph={graph} pointed={pointed} selected={selected} onPoint={point} onSelect={pick} />
        )}
      </div>
    </div>
  );
}
