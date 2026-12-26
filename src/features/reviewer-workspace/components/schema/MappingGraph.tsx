import { useId, useMemo, useState } from "react";
import { Menu, Preview, SearchInput } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import {
  emptyViews,
  GRAPH_KINDS,
  isMore,
  itemsOf,
  layoutOf,
  lineId,
  traceOf,
  type ColumnOrder,
  type ColumnView,
  type GraphKind,
  type GraphNode,
  type MappingGraph as Graph,
  type PlacedLine,
  type Slot,
  type Trace,
} from "../../model/schemaMapping";
import { KINDS, KindTip } from "./kinds";

/** The height of a slot, and the width of the gap a pair of columns' lines run through, in pixels. */
const ROW = 32;
const GUTTER = 72;
/** Each column's name, its unit, and what it holds, which its head previews. */
const COLUMNS: Record<GraphKind, { head: string; unit: [string, string]; about: string }> = {
  wording: { head: "Printed", unit: ["wording", "wordings"], about: "The words each paper printed, as the run found them." },
  field: { head: "Field", unit: ["field", "fields"], about: "The fields that read those words." },
  value: { head: "Value", unit: ["value", "values"], about: "What each field read the words as: an entry of the field's list, or one waiting to join it." },
};
/** What each order is called. */
const ORDERS: Record<ColumnOrder, string> = { most: "Most rows", fewest: "Fewest rows", fields: "Field order" };
/** The gaps, each between a column and the next, with what it says its lines are. */
const GAPS = [
  { from: "wording", label: "Each field read from the wordings it names" },
  { from: "field", label: "Each value read by the fields that name it" },
] as const;

/** A box is selected by its own key, or, for a wording, by the printed field the list selected. */
const isSelf = (node: GraphNode, key: string | null) =>
  key !== null && (node.key === key || (key.startsWith("p:") && node.kind === "wording" && node.printed.includes(key.slice(2))));

type State = "normal" | "selected" | "path" | "dim";

type NodeProps = {
  node: GraphNode;
  state: State;
  pointed: boolean;
  onSelect: () => void;
  onPoint: (on: boolean) => void;
};

/** The hourglass's words, so the mark and the preview say the same. */
const WAITING = KINDS.waiting.label.charAt(0).toUpperCase() + KINDS.waiting.label.slice(1);

/** What a value's preview shows: its name, then its entry's scope and excludes, or that it waits. */
function ValueDetails({ node }: { node: GraphNode }) {
  return (
    <>
      <p className="m-0 font-medium">{node.name}</p>
      {node.waiting ? (
        <p className="m-0">{WAITING}: no entry of its list holds it yet.</p>
      ) : (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
          {node.scope && (
            <>
              <dt className="text-muted-foreground">Covers</dt>
              <dd className="m-0">{node.scope}</dd>
            </>
          )}
          {node.excludes && (
            <>
              <dt className="text-muted-foreground">Does not cover</dt>
              <dd className="m-0">{node.excludes}</dd>
            </>
          )}
        </dl>
      )}
    </>
  );
}

/**
 * A box fills its slot; the icon, where it has one, sits beside the button,
 * which names it by `aria-describedby`. A value that waits, or whose entry has
 * a scope or excludes, previews them on hover or focus; any other box names
 * itself by its title.
 */
function Box({ node, state, pointed, onSelect, onPoint }: NodeProps) {
  const tip = useId();
  const rows = `${node.rows} ${node.rows === 1 ? "row" : "rows"}`;
  const note = node.shared > 1 ? `${rows} · ${node.shared} fields at once` : rows;
  const previewed = node.waiting || node.scope !== "" || node.excludes !== "";
  const button = (
    <button
      aria-describedby={node.waiting ? tip : undefined}
      aria-pressed={state === "selected"}
      className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 bg-transparent p-0 text-left focus-visible:outline-hidden"
      data-node={node.key}
      data-pointed={pointed}
      data-state={state}
      title={previewed ? undefined : node.name}
      type="button"
      onBlur={() => onPoint(false)}
      onClick={onSelect}
      onFocus={() => onPoint(true)}
    >
      <span className="truncate">{node.kind === "wording" ? `“${node.name}”` : node.name}</span>
      <span className="ml-auto shrink-0 text-xs tabular-nums">{note}</span>
    </button>
  );
  return (
    <div
      className={cn(
        "flex h-full items-center gap-1.5 rounded-md px-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-mc-ink-accent",
        KINDS[node.kind].box,
        node.kind === "field" && "font-medium",
        state === "selected" && "ring-2 ring-inset ring-mc-ink-accent",
        state === "dim" && !pointed && "border-current/25 bg-transparent",
        pointed && "border-mc-tint-gold-ink bg-mc-tint-gold-fill text-mc-tint-gold-ink"
      )}
      data-box={node.key}
      onPointerEnter={() => onPoint(true)}
      onPointerLeave={() => onPoint(false)}
    >
      {node.waiting && <KindTip id={tip} of="waiting" />}
      {previewed ? (
        <Preview className="grid max-w-sm gap-1 text-sm" details={<ValueDetails node={node} />}>
          {button}
        </Preview>
      ) : (
        button
      )}
    </div>
  );
}

type ToggleProps = { slot: Extract<Slot, { toggle: string }>; kind: GraphKind; state: State; pointed: boolean; onToggle: () => void };

/** "+n more" and the foot: a button in its slot with no box. */
function Toggle({ slot, kind, state, pointed, onToggle }: ToggleProps) {
  const unit = COLUMNS[kind].unit;
  const n = slot.keys.length;
  const words =
    slot.toggle === "more" ? (slot.open ? "Show fewer" : `+${n} more ${unit[n === 1 ? 0 : 1]}`) : slot.open ? `Hide ${unit[1]} with no rows` : `+${n} ${unit[n === 1 ? 0 : 1]} with no rows`;
  return (
    <button
      aria-expanded={slot.open}
      className={cn(
        "flex h-full w-full cursor-pointer items-center bg-transparent px-2 text-left text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mc-ink-accent",
        pointed && "text-mc-tint-gold-ink"
      )}
      data-empty={slot.toggle === "empty" ? kind : undefined}
      data-more={slot.toggle === "more" ? kind : undefined}
      data-pointed={pointed}
      data-state={state}
      type="button"
      onClick={onToggle}
    >
      {words}
    </button>
  );
}

const centre = (slot: number) => slot * ROW + ROW / 2;
const curve = (line: PlacedLine) => {
  const a = centre(line.from.slot);
  const b = centre(line.to.slot);
  return `M0 ${a} C${GUTTER / 2} ${a} ${GUTTER / 2} ${b} ${GUTTER} ${b}`;
};

type Props = {
  graph: Graph;
  selected: string | null;
  pointed: string | null;
  onSelect: (key: string) => void;
  onPoint: (key: string, on: boolean) => void;
};

/**
 * An entity's printed wordings, the fields that read them and the values those
 * read, in three columns joined by curved lines. Each head holds the kind's icon
 * and the name, one button previewing what the column holds, then the count, a
 * search and an ordering; a column shows its first
 * `COLUMN_SHOWN` items in that order; "+n more" opens the rest and the foot the
 * items with no rows.
 *
 * Each gap is `GUTTER` wide and holds an SVG at that size, a line running from the
 * edge of one column to the edge of the next, and a slot is `ROW` tall in its
 * column and in the line: a box and a line meet at every width. A box and a line
 * never move: the selection fades what lies off its path, and pointing traces a
 * path in a second colour on top.
 */
export function MappingGraph({ graph, selected, pointed, onSelect, onPoint }: Props) {
  const [views, setViews] = useState(emptyViews);
  const change = (kind: GraphKind, over: Partial<ColumnView>) => setViews((now) => ({ ...now, [kind]: { ...now[kind], ...over } }));
  const all = useMemo(() => itemsOf(graph), [graph]);
  const searching = GRAPH_KINDS.some((kind) => views[kind].query.trim() !== "");
  const { slots, lines, kept } = useMemo(() => layoutOf(graph, views), [graph, views]);
  const selection = useMemo(() => (selected === null ? undefined : traceOf(graph, selected)), [graph, selected]);
  // Pointing at an item of the selection adds nothing.
  const tracing = useMemo(() => (pointed === null || pointed === selected || selection?.nodes.has(pointed) ? undefined : traceOf(graph, pointed)), [graph, pointed, selected, selection]);

  const height = Math.max(ROW, ...GRAPH_KINDS.map((kind) => slots[kind].length * ROW));
  const named = useMemo(() => new Map(GRAPH_KINDS.flatMap((kind) => all[kind]).map((node) => [node.key, node.name])), [all]);
  const nameOf = (key: string) => named.get(key) ?? key;
  const titleOf = (line: PlacedLine) => {
    const [from, to] = line.ends;
    const more = (end: PlacedLine["from"]) => `${line.hidden} more ${COLUMNS[end.kind].unit[line.hidden === 1 ? 0 : 1]}`;
    const heldFrom = isMore(from);
    const heldTo = isMore(to);
    if (heldFrom && heldTo) return `${line.links.length} readings between more ${COLUMNS[line.from.kind].unit[1]} and more ${COLUMNS[line.to.kind].unit[1]}`;
    if (heldFrom) return `${nameOf(to)} read from ${more(line.from)}`;
    if (heldTo) return `${more(line.to)} read from ${nameOf(from)}`;
    return `${nameOf(to)} read from ${nameOf(from)} in ${line.rows} ${line.rows === 1 ? "row" : "rows"}`;
  };
  const stateOf = (node: GraphNode): State => (!selection ? "normal" : isSelf(node, selected) ? "selected" : selection.nodes.has(node.key) ? "path" : "dim");
  const held = (trace: Trace | undefined, keys: string[]) => trace !== undefined && keys.some((key) => trace.nodes.has(key));
  const onPath = (line: PlacedLine) => selection !== undefined && line.links.some((id) => selection.links.has(id));
  const traced = (line: PlacedLine) => tracing !== undefined && line.links.some((id) => tracing.links.has(id));

  return (
    <div className="grid min-w-[36rem]" data-testid="mapping-graph" style={{ gridTemplateColumns: `minmax(0,1fr) ${GUTTER}px minmax(0,1fr) ${GUTTER}px minmax(0,1fr)` }}>
      {GRAPH_KINDS.flatMap((kind, i) => {
        const spec = COLUMNS[kind];
        const Icon = KINDS[kind].Icon;
        const total = all[kind].length;
        const unit = spec.unit[total === 1 ? 0 : 1];
        const orders: ColumnOrder[] = kind === "field" ? ["most", "fewest"] : ["most", "fewest", "fields"];
        const head = (
          <div className="flex flex-col" data-head={kind} key={kind}>
            <div className="flex h-8 items-center">
              <h3 className="-m-0.5 min-w-0 truncate p-0.5 text-sm font-medium">
                <Preview details={<p className="m-0 max-w-xs text-sm">{spec.about}</p>}>
                  <button
                    className="inline-flex cursor-help items-center gap-1.5 rounded-sm bg-transparent p-0 align-middle font-medium focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-mc-ink-accent"
                    data-head-name={kind}
                    type="button"
                  >
                    <Icon className={KINDS[kind].className} />
                    {spec.head}
                  </button>
                </Preview>{" "}
                <span className="font-normal text-muted-foreground">
                  · {searching ? `${kept[kind]} of ${total}` : total} {unit}
                </span>
              </h3>
            </div>
            <div className="flex h-12 items-center">
              <SearchInput aria-label={`Search ${spec.unit[1]}`} value={views[kind].query} onChange={(query) => change(kind, { query })} />
            </div>
            <div className="flex h-11 items-center justify-end">
              <Menu
                align="end"
                items={orders.map((id) => ({ id, label: ORDERS[id] }))}
                selected={[views[kind].order]}
                trigger={
                  <>
                    <span className="sr-only">Order {spec.unit[1]}: </span>
                    {ORDERS[views[kind].order]}
                  </>
                }
                variant="text"
                onSelectionChange={(ids) => {
                  const next = ids.find((id) => id !== views[kind].order);
                  if (next) change(kind, { order: next });
                }}
              />
            </div>
          </div>
        );
        const caption = i < GAPS.length && (
          <span aria-hidden="true" className="flex h-8 items-center justify-center whitespace-nowrap text-[10px] uppercase tracking-wide text-muted-foreground" key={`${kind}-gap`}>
            read from
          </span>
        );
        return [head, caption];
      })}
      {GRAPH_KINDS.flatMap((kind, i) => {
        const body = (
          <div className="relative" data-column={kind} key={kind} style={{ height }}>
            {slots[kind].map((slot, at) => (
              <div className="absolute inset-x-0 py-0.5" key={"node" in slot ? slot.node.key : `${slot.toggle}:${kind}`} style={{ top: at * ROW, height: ROW }}>
                {"node" in slot ? (
                  <Box
                    node={slot.node}
                    pointed={held(tracing, [slot.node.key])}
                    state={stateOf(slot.node)}
                    onPoint={(on) => onPoint(slot.node.key, on)}
                    onSelect={() => onSelect(slot.node.key)}
                  />
                ) : (
                  <Toggle
                    kind={kind}
                    pointed={held(tracing, slot.keys)}
                    slot={slot}
                    state={!selection ? "normal" : held(selection, slot.keys) ? "path" : "dim"}
                    onToggle={() => change(kind, slot.toggle === "more" ? { open: !slot.open } : { empty: !slot.open })}
                  />
                )}
              </div>
            ))}
          </div>
        );
        const gap = GAPS[i];
        if (!gap) return [body];
        const mine = lines.filter((line) => line.from.kind === gap.from);
        return [
          body,
          <svg
            aria-label={gap.label}
            className="pointer-events-none block"
            height={height}
            key={`${kind}-lines`}
            role="img"
            viewBox={`0 0 ${GUTTER} ${height}`}
            width={GUTTER}
          >
            {mine.map((line) => (
              <path
                className={cn("fill-none stroke-mc-line-accent", selection && !onPath(line) && "opacity-15")}
                d={curve(line)}
                data-link={lineId(line)}
                data-rows={line.rows}
                data-state={!selection ? "normal" : onPath(line) ? "path" : "dim"}
                key={lineId(line)}
                strokeWidth={1.5}
              >
                <title>{titleOf(line)}</title>
              </path>
            ))}
            {mine.filter(traced).map((line) => (
              <path className="fill-none stroke-mc-tint-gold-ink" d={curve(line)} data-pointed-link={lineId(line)} key={lineId(line)} strokeWidth={2.5} />
            ))}
          </svg>,
        ];
      })}
    </div>
  );
}
