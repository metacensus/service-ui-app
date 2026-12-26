import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { cn } from "@/lib/utils";
import { vocabulariesQuery } from "@/features/extraction";
import { useRun, type FrameRead } from "../../data/api-schema";
import type { RecordTable } from "../../model/schemaRecords";
import { mappingGraphOf, mappingOf, type MappingEntry } from "../../model/schemaMapping";
import { MappingGraph } from "./MappingGraph";
import { KindTip, type Kind, type Mark } from "./kinds";

type EntryProps = {
  entry: MappingEntry;
  /** The mark it wears where that is not its kind's own. */
  mark?: Kind | Mark;
  selected: boolean;
  onSelect: () => void;
  onPoint: (on: boolean) => void;
  /** Drawn under a printed field it reads. */
  nested?: boolean;
};

/** One line of the list: its kind's icon, named on hover, and its name, a button that selects it. */
function Entry({ entry, mark, selected, onSelect, onPoint, nested }: EntryProps) {
  const tip = useId();
  return (
    <li
      className={cn(
        "flex items-center gap-2 rounded-md px-2 py-1 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-mc-ink-accent",
        selected && "ring-2 ring-inset ring-mc-ink-accent",
        nested && "ml-6"
      )}
      onPointerEnter={() => onPoint(true)}
      onPointerLeave={() => onPoint(false)}
    >
      <KindTip id={tip} of={mark ?? entry.kind} />
      <button
        aria-describedby={tip}
        aria-pressed={selected}
        className="min-w-0 flex-1 cursor-pointer bg-transparent p-0 text-left focus-visible:outline-hidden"
        data-entry={entry.key}
        title={entry.name}
        type="button"
        onBlur={() => onPoint(false)}
        onClick={onSelect}
        onFocus={() => onPoint(true)}
      >
        <span className="block truncate">{entry.name}</span>
      </button>
    </li>
  );
}

/** A list entry's key in the highlight: a field is itself, a printed field its wordings. */
const keyOf = (entry: MappingEntry) => `${entry.kind === "field" ? "f" : "p"}:${entry.key}`;

/**
 * An entity's fields as a list: each printed field with the fields that read
 * it under it, then the fields with no printed field, then the printed fields
 * no field reads; and, beside it, the graph of the wordings, fields and values
 * read. The list and the graph share one selection, which a click sets, and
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
  const item = (entry: MappingEntry, nested = false, mark?: Kind | Mark) => {
    const key = keyOf(entry);
    return <Entry entry={entry} key={entry.key} mark={mark} nested={nested} selected={selected === key} onPoint={(on) => point(key, on)} onSelect={() => pick(key)} />;
  };

  if (mapping.printed.length + mapping.unprinted.length + mapping.unread.length === 0)
    return <p className="text-sm text-muted-foreground">This table holds no fields.</p>;

  return (
    <div className="grid grid-cols-[minmax(11rem,18rem)_minmax(0,1fr)] items-start gap-6">
      <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-0.5">
        {mapping.printed.map((printed) => (
          <li key={printed.key}>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
              {item(printed)}
              {printed.readers.map((reader) => item(reader, true))}
            </ul>
          </li>
        ))}
        {mapping.unprinted.map((entry) => item(entry))}
        {mapping.unread.map((entry) => item(entry, false, "printed"))}
      </ul>
      <div className="overflow-x-auto">
        {graph.links.length === 0 ? (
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
