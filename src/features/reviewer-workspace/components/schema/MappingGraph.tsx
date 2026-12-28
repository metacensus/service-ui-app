import { useMemo, useState, type KeyboardEvent } from "react";
import { counted, Menu, Preview, SearchInput, Tooltip } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import {
  emptyViews,
  GRAPH_KINDS,
  isMore,
  itemsOf,
  layoutOf,
  lineId,
  linksOf,
  traceOf,
  type ColumnOrder,
  type ColumnView,
  type GraphBand,
  type GraphKind,
  type GraphNode,
  type MappingGraph as Graph,
  type PlacedLine,
  type Slot,
  type Trace,
} from "../../model/schemaMapping";
import { Details, KINDS } from "./kinds";

/** The height of a slot, and the width of the gap a pair of columns' lines run through, in pixels. */
const ROW = 32;
const GUTTER = 72;
/** The graph's five tracks: three columns with a `GUTTER` between each. */
const TEMPLATE = `minmax(0,1fr) ${GUTTER}px minmax(0,1fr) ${GUTTER}px minmax(0,1fr)`;
/** Each column's title, its unit, and what it holds, which its head previews. */
const COLUMNS: Record<GraphKind, { head: string; unit: [string, string]; about: string }> = {
  wording: { head: "Printed wording", unit: ["wording", "wordings"], about: "The words each paper printed, as the run found them." },
  field: { head: "Schema field", unit: ["field", "fields"], about: "The fields that read those words, then, on straight bands, the fields copied as printed or made by a rule." },
  value: { head: "Value read", unit: ["value", "values"], about: "What each field read the words as: an entry of the field's list, or one waiting to join it." },
};
/** What a band's mark says: a copied field's "=", and a computed field's rule. */
const COPIED = "Copied as printed: the value is the paper's own, with no reading";
const ruleOf = (band: GraphBand) => `Made by a rule${band.rule ? `: ${band.rule}` : ""}`;
/** What each order is called. */
const ORDERS: Record<ColumnOrder, string> = { most: "Most rows", fewest: "Fewest rows", fields: "Field order" };
/**
 * The gaps, each between a column and the next: what it says its lines are,
 * and how a line says what it joins, its field the subject.
 */
const GAPS = [
  { from: "wording", label: "Lines from each wording to the field that read it", says: (wording: string, field: string) => `${field} read ${wording}` },
  { from: "field", label: "Lines from each field to the value it became", says: (field: string, value: string) => `${field} became ${value}` },
] as const;
const gapOf = (kind: GraphKind) => GAPS.find((gap) => gap.from === kind)!;
const inRows = (rows: number) => `in ${rows} ${rows === 1 ? "row" : "rows"}`;
/** The readings the path line names before it counts the rest. */
const SAID = 5;
const readings = (n: number, more = false) => `${n} ${more ? "more " : ""}${n === 1 ? "reading" : "readings"}`;

/** A box is selected by its own key, or, as the list selects a printed field, by that field's name: a wording read from it, or a band's field that is it. */
const isSelf = (node: GraphNode, key: string | null) =>
  key !== null &&
  (node.key === key || (key.startsWith("p:") && (node.kind === "wording" ? node.printed.includes(key.slice(2)) : node.key === `f:${key.slice(2)}`)));

type State = "normal" | "selected" | "path" | "dim";

type NodeProps = {
  node: GraphNode;
  state: State;
  pointed: boolean;
  onSelect: () => void;
  onPoint: (on: boolean) => void;
};

/** A box's words: a wording quoted, as printed; a field or a value plain. */
const shownName = (node: GraphNode) => (node.kind === "wording" ? `“${node.name}”` : node.name);
/** A box's rows, and how many fields read it at once where that is more than one. */
const noteOf = (node: GraphNode) => (node.shared > 1 ? `${counted(node.rows, "row")} · ${counted(node.shared, "field")} at once` : counted(node.rows, "row"));
/** The hourglass's words, so the mark and the preview say the same. */
const WAITING = KINDS.waiting.label.charAt(0).toUpperCase() + KINDS.waiting.label.slice(1);

/** What a box's preview shows, as `Details`: its rows and how many fields read it at once, then whether it waits, or its entry's scope and excludes. */
function BoxDetails({ node }: { node: GraphNode }) {
  return (
    <Details name={shownName(node)} of={node.kind}>
      <span className="text-xs">{noteOf(node)}</span>
      {node.waiting && (
        <span className="flex items-center gap-1.5 text-xs [--mc-icon-size:14px]">
          <KINDS.waiting.Icon className={KINDS.waiting.className} />
          {WAITING}: no entry of its list holds it yet.
        </span>
      )}
      {(node.scope || node.excludes) && (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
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
    </Details>
  );
}

/**
 * A box fills its slot with one button, which previews `BoxDetails` on hover
 * or focus; a value that waits draws the hourglass inside it, which the
 * preview names.
 */
function Box({ node, state, pointed, onSelect, onPoint }: NodeProps) {
  return (
    <div
      className={cn(
        "flex h-full items-center rounded-md px-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-mc-ink-accent",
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
      <Preview details={<BoxDetails node={node} />}>
        <button
          aria-pressed={state === "selected"}
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 bg-transparent p-0 text-left focus-visible:outline-hidden"
          data-node={node.key}
          data-pointed={pointed}
          data-state={state}
          type="button"
          onBlur={() => onPoint(false)}
          onClick={onSelect}
          onFocus={() => onPoint(true)}
        >
          {node.waiting && <KINDS.waiting.Icon className={`shrink-0 ${KINDS.waiting.className}`} data-waiting="" />}
          <span className="truncate">{shownName(node)}</span>
          <span className="ml-auto shrink-0 text-xs tabular-nums">{noteOf(node)}</span>
        </button>
      </Preview>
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

type GapProps = {
  gap: (typeof GAPS)[number];
  lines: PlacedLine[];
  height: number;
  wordsOf: (line: PlacedLine) => string;
  stateOf: (line: PlacedLine) => State;
  traced: (line: PlacedLine) => boolean;
};

/**
 * The lines between two columns, one tab stop whose lines the arrow keys walk
 * in the order `lines` come. A line names itself by its words, shown on hover and on
 * focus, and draws in the pointed colour while hovered or focused.
 */
function Gap({ gap, lines: ordered, height, wordsOf, stateOf, traced }: GapProps) {
  const [current, setCurrent] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const stop = ordered.some((line) => lineId(line) === current) ? current : ordered[0] && lineId(ordered[0]);
  const move = (event: KeyboardEvent<SVGPathElement>, at: number) => {
    const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: ordered.length - 1 } as Record<string, number>)[event.key];
    if (to === undefined) return;
    event.preventDefault();
    event.currentTarget.ownerSVGElement?.querySelectorAll<SVGPathElement>("[data-line-target]")[Math.max(0, Math.min(ordered.length - 1, to))]?.focus();
  };
  return (
    <svg aria-label={gap.label} className="pointer-events-none block" height={height} role="group" viewBox={`0 0 ${GUTTER} ${height}`} width={GUTTER}>
      {ordered.map((line) => (
        <path
          className={cn("fill-none stroke-mc-line-accent", stateOf(line) === "dim" && "opacity-15")}
          d={curve(line)}
          data-link={lineId(line)}
          data-rows={line.rows}
          data-state={stateOf(line)}
          key={lineId(line)}
          strokeWidth={1.5}
        />
      ))}
      {ordered
        .filter((line) => traced(line) || lineId(line) === hot)
        .map((line) => (
          <path className="fill-none stroke-mc-tint-gold-ink" d={curve(line)} data-pointed-link={lineId(line)} key={lineId(line)} strokeWidth={2.5} />
        ))}
      {ordered.map((line, at) => {
        const id = lineId(line);
        return (
          <Tooltip key={id} label={wordsOf(line)}>
            <path
              className="fill-none stroke-transparent outline-none"
              d={curve(line)}
              data-line-target={id}
              role="img"
              strokeWidth={16}
              style={{ pointerEvents: "stroke" }}
              tabIndex={id === stop ? 0 : -1}
              onBlur={() => setHot(null)}
              onFocus={() => {
                setCurrent(id);
                setHot(id);
              }}
              onKeyDown={(event) => move(event, at)}
              onPointerEnter={() => setHot(id)}
              onPointerLeave={() => setHot(null)}
            />
          </Tooltip>
        );
      })}
    </svg>
  );
}

const centre = (slot: number) => slot * ROW + ROW / 2;
const curve = (line: PlacedLine) => {
  const a = centre(line.from.slot);
  const b = centre(line.to.slot);
  return `M0 ${a} C${GUTTER / 2} ${a} ${GUTTER / 2} ${b} ${GUTTER} ${b}`;
};

type BandProps = { band: GraphBand; state: State; pointed: boolean; onSelect: () => void; onPoint: (on: boolean) => void };

/**
 * A field no reading made, as one row across the three columns: a straight
 * line through its field's box, with no Printed or Value box. A copied field's
 * line runs from Printed's edge and is marked "=" where a read field's value
 * would be; a computed field's starts from its rule, at Printed's inner edge.
 */
function Band({ band, state, pointed, onSelect, onPoint }: BandProps) {
  return (
    <div className="grid" data-band={band.node.key} data-band-mode={band.mode} style={{ gridTemplateColumns: TEMPLATE, height: ROW }}>
      <span
        aria-hidden="true"
        className={cn(
          "row-start-1 h-[1.5px] self-center",
          band.mode === "stated" ? "col-[1/-1]" : "col-[2/-1]",
          pointed ? "bg-mc-tint-gold-ink" : "bg-mc-line-accent",
          state === "dim" && !pointed && "opacity-15"
        )}
        data-band-line=""
      />
      {band.mode === "computed" && (
        <Tooltip label={ruleOf(band)}>
          <span
            className={cn("col-start-1 row-start-1 min-w-0 self-center justify-self-end truncate rounded-sm border border-mc-series-3 px-1.5 text-xs text-muted-foreground", state === "dim" && !pointed && "opacity-40")}
            data-rule=""
            role="img"
            tabIndex={-1}
          >
            ƒ {band.rule || "rule"}
          </span>
        </Tooltip>
      )}
      <div className="col-start-3 row-start-1 min-w-0 py-0.5">
        <Box node={band.node} pointed={pointed} state={state} onPoint={onPoint} onSelect={onSelect} />
      </div>
      {band.mode === "stated" && (
        <Tooltip label={COPIED}>
          <span
            className={cn("col-start-4 row-start-1 self-center justify-self-center rounded-full border border-mc-line-accent bg-background px-2 text-sm leading-5 font-semibold text-mc-ink-accent", state === "dim" && !pointed && "opacity-40")}
            data-copied=""
            role="img"
            tabIndex={-1}
          >
            =
          </span>
        </Tooltip>
      )}
    </div>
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
 * read, in three columns joined by curved lines, each gap captioned "read from"
 * as a connector at the foot of the heads; below them, a `Band` for each field
 * no reading made. Each head holds the kind's icon and the column's title, one
 * button previewing what the column holds, and its count, then a search and
 * an ordering on one line; a column shows its first `COLUMN_SHOWN` items in
 * that order; "+n more" opens the rest and the foot the items with no rows.
 *
 * Each gap is `GUTTER` wide and holds an SVG at that size, a line running from the
 * edge of one column to the edge of the next, and a slot is `ROW` tall in its
 * column and in the line: a box and a line meet at every width. A box and a line
 * never move: the selection fades what lies off its path, and pointing traces a
 * path in a second colour on top. Under the columns, a status line says the
 * selection's path in words: its first `SAID` readings, held-back ones
 * included, then how many more.
 */
export function MappingGraph({ graph, selected, pointed, onSelect, onPoint }: Props) {
  const [views, setViews] = useState(emptyViews);
  const change = (kind: GraphKind, over: Partial<ColumnView>) => setViews((now) => ({ ...now, [kind]: { ...now[kind], ...over } }));
  const all = useMemo(() => itemsOf(graph), [graph]);
  const searching = GRAPH_KINDS.some((kind) => views[kind].query.trim() !== "");
  const { slots, lines, kept, bands } = useMemo(() => layoutOf(graph, views), [graph, views]);
  const selection = useMemo(() => (selected === null ? undefined : traceOf(graph, selected)), [graph, selected]);
  // Pointing at an item of the selection adds nothing.
  const tracing = useMemo(() => (pointed === null || pointed === selected || selection?.nodes.has(pointed) ? undefined : traceOf(graph, pointed)), [graph, pointed, selected, selection]);

  // With only bands, the columns hold no slot and take no height.
  const height = Math.max(graph.bands.length > 0 ? 0 : ROW, ...GRAPH_KINDS.map((kind) => slots[kind].length * ROW));
  const nodes = useMemo(() => new Map([...GRAPH_KINDS.flatMap((kind) => all[kind]), ...graph.bands.map((band) => band.node)].map((node) => [node.key, node])), [all, graph.bands]);
  const band = selected === null ? undefined : graph.bands.find((one) => isSelf(one.node, selected));
  // A wording reads as printed, in quotes.
  const nameOf = (key: string) => {
    const node = nodes.get(key);
    return node ? shownName(node) : key;
  };
  const wordsOf = (line: PlacedLine) => {
    const [from, to] = line.ends;
    const more = (end: PlacedLine["from"]) => `${line.hidden} more ${COLUMNS[end.kind].unit[line.hidden === 1 ? 0 : 1]}`;
    const heldFrom = isMore(from);
    const heldTo = isMore(to);
    if (heldFrom && heldTo) return `${line.links.length} readings between more ${COLUMNS[line.from.kind].unit[1]} and more ${COLUMNS[line.to.kind].unit[1]}`;
    const says = gapOf(line.from.kind).says(heldFrom ? more(line.from) : nameOf(from), heldTo ? more(line.to) : nameOf(to));
    return heldFrom || heldTo ? says : `${says} ${inRows(line.rows)}`;
  };
  const stateOf = (node: GraphNode): State => (!selection ? "normal" : isSelf(node, selected) ? "selected" : selection.nodes.has(node.key) ? "path" : "dim");
  const held = (trace: Trace | undefined, keys: string[]) => trace !== undefined && keys.some((key) => trace.nodes.has(key));
  const onPath = (line: PlacedLine) => selection !== undefined && line.links.some((id) => selection.links.has(id));
  const traced = (line: PlacedLine) => tracing !== undefined && line.links.some((id) => tracing.links.has(id));
  // The selection's path in words; a point leaves it be, so hovering never moves the page.
  const told = (selection ? linksOf(graph, selection) : []).flatMap((link) => {
    const from = nodes.get(link.from);
    return from ? [`${gapOf(from.kind).says(nameOf(link.from), nameOf(link.to))} ${inRows(link.rows)}`] : [];
  });
  // A band holds no reading: it says how its value came to be.
  const banded = band && `Path · ${band.node.name} ${band.mode === "stated" ? "copied as printed" : `made by a rule${band.rule ? `, ${band.rule},` : ""}`} ${inRows(band.node.rows)}`;

  return (
    <div className="grid min-w-[36rem]" data-testid="mapping-graph" style={{ gridTemplateColumns: TEMPLATE }}>
      {GRAPH_KINDS.flatMap((kind, i) => {
        const spec = COLUMNS[kind];
        const Icon = KINDS[kind].Icon;
        const total = all[kind].length + (kind === "field" ? graph.bands.length : 0);
        const unit = spec.unit[total === 1 ? 0 : 1];
        const orders: ColumnOrder[] = kind === "field" ? ["most", "fewest"] : ["most", "fewest", "fields"];
        const head = (
          <div className="flex flex-col" data-head={kind} key={kind}>
            <div className="flex h-8 items-center">
              <h3 className="-m-0.5 min-w-0 truncate p-0.5 text-sm font-medium">
                <Preview
                  details={
                    <Details name={spec.head} of={kind}>
                      <span className="text-xs">{spec.about}</span>
                    </Details>
                  }
                >
                  <button
                    className="inline-flex items-center gap-1.5 rounded-sm bg-transparent p-0 align-middle font-medium focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-mc-ink-accent"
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
            <div className="flex h-11 items-center gap-1" data-head-controls="">
              <SearchInput aria-label={`Search ${spec.unit[1]}`} className="min-w-0 flex-1" value={views[kind].query} onChange={(query) => change(kind, { query })} />
              <div className="shrink-0">
                <Menu
                  align="end"
                  items={orders.map((id) => ({ id, label: ORDERS[id] }))}
                  selected={views[kind].order}
                  selectionMode="single"
                  trigger={
                    <>
                      <span className="sr-only">Order {spec.unit[1]}: </span>
                      {ORDERS[views[kind].order]}
                    </>
                  }
                  variant="text"
                  onSelectionChange={(order) => change(kind, { order })}
                />
              </div>
            </div>
          </div>
        );
        // A connector at the foot of the heads, just over the lines it names, apart from the titles.
        const caption = i < GAPS.length && (
          <span aria-hidden="true" className="flex flex-col items-center justify-end pb-1 text-muted-foreground" data-caption="" key={`${kind}-gap`}>
            <span className="whitespace-nowrap text-[10px] leading-3 uppercase tracking-wide">read from</span>
            <svg className="block" fill="none" height="8" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.25} viewBox="0 0 56 8" width="56">
              <path d="M55 4H1M5 1 1 4l4 3" />
            </svg>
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
        return [
          body,
          <Gap
            gap={gap}
            height={height}
            key={`${kind}-lines`}
            lines={lines.filter((line) => line.from.kind === gap.from).sort((a, b) => a.from.slot - b.from.slot || a.to.slot - b.to.slot)}
            stateOf={(line) => (!selection ? "normal" : onPath(line) ? "path" : "dim")}
            traced={traced}
            wordsOf={wordsOf}
          />,
        ];
      })}
      {bands.length > 0 && (
        <div className="col-span-full" data-testid="mapping-bands">
          {bands.map((one) => (
            <Band
              band={one}
              key={one.node.key}
              pointed={held(tracing, [one.node.key])}
              state={stateOf(one.node)}
              onPoint={(on) => onPoint(one.node.key, on)}
              onSelect={() => onSelect(one.node.key)}
            />
          ))}
        </div>
      )}
      <p className="col-span-full mt-2 text-sm text-muted-foreground" data-testid="mapping-path" role="status">
        {banded
          ? banded
          : told.length === 0
          ? "Select a box to read its path in words."
          : `Path · ${readings(told.length)}: ${[...told.slice(0, SAID), ...(told.length > SAID ? [`and ${readings(told.length - SAID, true)}`] : [])].join("; ")}`}
      </p>
    </div>
  );
}
