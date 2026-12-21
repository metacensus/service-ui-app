import { useMemo, useState } from "react";
import { SearchInput } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import { COLUMN_SHOWN, linkId, traceOf, type GraphKind, type GraphNode, type MappingGraph as Graph, type Trace } from "../../model/schemaMapping";
import { KINDS, KindIcon } from "./kinds";

const HEAD = 32;
const SEARCH = 48;
const ROW = 32;
/** Each column's left edge and width, in percent of the graph; the lines run through the gaps. */
const COLUMNS: Record<GraphKind, { left: number; width: number; head: string; unit: [string, string]; label: string }> = {
  wording: { left: 0, width: 27, head: "Printed", unit: ["wording", "wordings"], label: "wordings" },
  field: { left: 37, width: 26, head: "Field", unit: ["field", "fields"], label: "fields" },
  value: { left: 73, width: 27, head: "Value", unit: ["value", "values"], label: "values" },
};

/** A box is selected by its own key, or, for a wording, by the printed field the list selected. */
const isSelf = (node: GraphNode, key: string | null) =>
  key !== null && (node.key === key || (key.startsWith("p:") && node.kind === "wording" && node.printed.includes(key.slice(2))));

type NodeProps = {
  node: GraphNode;
  state: "normal" | "selected" | "path" | "dim";
  pointed: boolean;
  onSelect: () => void;
  onPoint: (on: boolean) => void;
};

function Node({ node, state, pointed, onSelect, onPoint }: NodeProps) {
  const kind = KINDS[node.kind];
  const rows = `${node.rows} ${node.rows === 1 ? "row" : "rows"}`;
  const note = node.shared > 1 ? `${rows} · ${node.shared} fields at once` : rows;
  return (
    <button
      aria-pressed={state === "selected"}
      className={cn(
        "my-0.5 flex h-7 w-full cursor-pointer items-center gap-1.5 border border-transparent bg-transparent px-2 text-left text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-mc-ink-accent",
        node.kind === "value" ? cn("rounded-lg", kind.box) : "rounded-md",
        node.kind === "field" && "font-medium",
        kind.className,
        state === "selected" && "border-mc-line-accent bg-mc-tint-blue-fill",
        state === "dim" && !pointed && "opacity-40",
        pointed && "border-mc-tint-gold-ink bg-mc-tint-gold-fill text-mc-tint-gold-ink"
      )}
      data-node={node.key}
      data-pointed={pointed}
      data-state={state}
      title={node.waiting ? `${node.name}: waiting for a value` : node.name}
      type="button"
      onBlur={() => onPoint(false)}
      onClick={onSelect}
      onFocus={() => onPoint(true)}
      onPointerEnter={() => onPoint(true)}
      onPointerLeave={() => onPoint(false)}
    >
      {node.kind === "field" && <span aria-hidden="true">◆</span>}
      {node.waiting && <KindIcon of="waiting" />}
      <span className="truncate">{node.kind === "wording" ? `“${node.name}”` : node.name}</span>
      <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{note}</span>
    </button>
  );
}

type Props = {
  graph: Graph;
  selected: string | null;
  pointed: string | null;
  onSelect: (key: string) => void;
  onPoint: (key: string, on: boolean) => void;
};

/**
 * An entity's printed wordings, the fields that read them and the values those
 * read, in three columns joined by curved lines. A column shows its first
 * `COLUMN_SHOWN` entries by row count, with a search over it once it holds more.
 * A box and a line never move: the selection dims what lies off its path, and
 * pointing traces a path in a second colour on top.
 */
export function MappingGraph({ graph, selected, pointed, onSelect, onPoint }: Props) {
  const [queries, setQueries] = useState<Record<GraphKind, string>>({ wording: "", field: "", value: "" });
  const all: Record<GraphKind, GraphNode[]> = { wording: graph.wordings, field: graph.fields, value: graph.values };
  const columns = (Object.keys(COLUMNS) as GraphKind[]).map((kind) => {
    const query = queries[kind].trim().toLowerCase();
    const matches = all[kind].filter((node) => node.name.toLowerCase().includes(query));
    const searchable = all[kind].length > COLUMN_SHOWN;
    return { kind, total: all[kind].length, shown: matches.slice(0, COLUMN_SHOWN), more: Math.max(0, matches.length - COLUMN_SHOWN), searchable };
  });
  const selection = useMemo(() => (selected === null ? undefined : traceOf(graph, selected)), [graph, selected]);
  // Pointing at an item of the selection adds nothing.
  const tracing = useMemo(() => (pointed === null || pointed === selected || selection?.nodes.has(pointed) ? undefined : traceOf(graph, pointed)), [graph, pointed, selected, selection]);

  const top = (column: (typeof columns)[number]) => HEAD + (column.searchable ? SEARCH : 0);
  const height = Math.max(...columns.map((column) => top(column) + column.shown.length * ROW + (column.more > 0 ? ROW : 0)), HEAD + ROW);
  const places = new Map(columns.flatMap((column) => column.shown.map((node, i) => [node.key, { y: top(column) + i * ROW + ROW / 2, kind: column.kind }] as const)));
  const drawn = graph.links.filter((link) => places.has(link.from) && places.has(link.to));
  const curve = (from: string, to: string) => {
    const a = places.get(from)!;
    const b = places.get(to)!;
    const x0 = COLUMNS[a.kind].left + COLUMNS[a.kind].width;
    const x1 = COLUMNS[b.kind].left;
    const mid = (x0 + x1) / 2;
    return `M${x0} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${x1} ${b.y}`;
  };
  const stateOf = (node: GraphNode): NodeProps["state"] =>
    !selection ? "normal" : isSelf(node, selected) ? "selected" : selection.nodes.has(node.key) ? "path" : "dim";
  const has = (trace: Trace | undefined, key: string) => trace?.nodes.has(key) ?? false;
  const nameOf = (key: string) => graph.wordings.concat(graph.fields, graph.values).find((node) => node.key === key)?.name ?? key;

  return (
    <div className="relative min-w-[36rem]" data-testid="mapping-graph" style={{ height }}>
      <svg aria-label="Each field read from the wordings it names, and the values it read" className="pointer-events-none absolute inset-0" height={height} preserveAspectRatio="none" role="img" viewBox={`0 0 100 ${height}`} width="100%">
        {drawn.map((link) => (
          <path
            className={cn("fill-none stroke-mc-line-accent", selection && !selection.links.has(linkId(link)) && "opacity-15")}
            d={curve(link.from, link.to)}
            data-link={linkId(link)}
            data-rows={link.rows}
            data-state={!selection ? "normal" : selection.links.has(linkId(link)) ? "path" : "dim"}
            key={linkId(link)}
            strokeWidth={1.5}
            style={{ vectorEffect: "non-scaling-stroke" }}
          >
            <title>{`${nameOf(link.to)} read from ${nameOf(link.from)} in ${link.rows} ${link.rows === 1 ? "row" : "rows"}`}</title>
          </path>
        ))}
        {drawn
          .filter((link) => tracing?.links.has(linkId(link)))
          .map((link) => (
            <path className="fill-none stroke-mc-tint-gold-ink" d={curve(link.from, link.to)} data-pointed-link={linkId(link)} key={linkId(link)} strokeWidth={2.5} style={{ vectorEffect: "non-scaling-stroke" }} />
          ))}
      </svg>
      {[COLUMNS.wording, COLUMNS.field].map((column) => (
        <span
          aria-hidden="true"
          className="absolute flex h-8 items-center justify-center whitespace-nowrap text-[10px] uppercase tracking-wide text-muted-foreground"
          key={column.head}
          style={{ left: `${column.left + column.width}%`, width: "10%" }}
        >
          read from
        </span>
      ))}
      {columns.map((column) => {
        const spec = COLUMNS[column.kind];
        return (
          <div className="absolute top-0" data-column={column.kind} key={column.kind} style={{ left: `${spec.left}%`, width: `${spec.width}%` }}>
            <h3 className="flex h-8 items-center gap-1 text-sm font-medium">
              {spec.head}{" "}
              <span className="font-normal text-muted-foreground">
                · {column.total} {spec.unit[column.total === 1 ? 0 : 1]}
              </span>
            </h3>
            {column.searchable && (
              <div className="flex h-12 items-center">
                <SearchInput aria-label={`Search ${spec.label}`} value={queries[column.kind]} onChange={(value) => setQueries({ ...queries, [column.kind]: value })} />
              </div>
            )}
            {column.shown.map((node) => (
              <Node
                node={node}
                pointed={has(tracing, node.key)}
                key={node.key}
                state={stateOf(node)}
                onPoint={(on) => onPoint(node.key, on)}
                onSelect={() => onSelect(node.key)}
              />
            ))}
            {column.more > 0 && (
              <p className="flex h-8 items-center px-2 text-xs text-muted-foreground" data-more={column.kind}>
                +{column.more} more
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
