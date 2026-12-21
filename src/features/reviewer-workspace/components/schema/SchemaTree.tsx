import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Tooltip } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import { levelsOf, recordTreeOf, type RecordTree } from "../../model/schemaRecords";
import { CARD_HEIGHT, CARD_WIDTH, TableCard } from "./TableCard";
import { TableDrawer } from "./TableDrawer";

const ROW_GAP = 16;
/** The room between two levels: the tab, its count, and the lines. */
const GUTTER = 144;
/** The tab's width, point included; it stands against its card's right edge. */
const TAB_WIDTH = 52;
/** Where a parent's lines begin: the tab's point. */
const LINES_FROM = TAB_WIDTH;
/** How far a folded parent's stubs reach before they fade out. */
const STUB_LENGTH = 56;

/** A pentagon pointing right: the tab's body, then its point at three quarters of the way. */
const TAB_SHAPE = "polygon(0 0, 76% 0, 100% 50%, 76% 100%, 0 100%)";

type Place = { x: number; y: number };

/** Each shown table's place: its level to the right of its parent's, level with it unless a sibling above holds the space. */
export function placesOf(tree: RecordTree, levels: string[][]): Map<string, Place> {
  const places = new Map<string, Place>();
  levels.forEach((level, i) => {
    let next = 0;
    for (const name of level) {
      const parent = tree.tables.get(name)!.parent;
      const parentY = parent === undefined ? 0 : places.get(parent)!.y;
      const y = Math.max(next, parentY);
      places.set(name, { x: i * (CARD_WIDTH + GUTTER), y });
      next = y + CARD_HEIGHT + ROW_GAP;
    }
  });
  return places;
}

/** Where a parent's lines and stubs begin: at its tab's point, level with the middle of its card. */
const origin = (from: Place) => ({ x0: from.x + CARD_WIDTH + LINES_FROM, y0: from.y + CARD_HEIGHT / 2 });

/** A curve from a parent's lines to the middle of a child's left edge. */
function curve(from: Place, to: Place): string {
  const { x0, y0 } = origin(from);
  const x1 = to.x;
  const y1 = to.y + CARD_HEIGHT / 2;
  const mid = (x0 + x1) / 2;
  return `M${x0} ${y0} C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`;
}

/** A short curve leaving a folded parent's tab, fanned out by its place among `count` children. */
function stub(from: Place, index: number, count: number): string {
  const { x0, y0 } = origin(from);
  const y1 = y0 + (index - (count - 1) / 2) * 10;
  return `M${x0} ${y0} C${x0 + STUB_LENGTH / 2} ${y0} ${x0 + STUB_LENGTH / 2} ${y1} ${x0 + STUB_LENGTH} ${y1}`;
}

const key = (kind: "table" | "line", name: string) => `${kind}:${name}`;

/** Whether the table, or the line to it, is in `levels`. */
const inView = (selection: string | null, levels: string[][]) =>
  selection !== null && levels.some((level) => level.some((name) => selection === key("table", name) || selection === key("line", name)));

/** A frame's tables over the shown papers as a record tree drilled left to right; a card or a line is selected by a click. */
export function SchemaTree({ frame, paperIds }: { frame: FrameRead; paperIds: ReadonlySet<string> }) {
  const tree = useMemo(() => recordTreeOf(frame, paperIds), [frame, paperIds]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  // The table whose fields the drawer shows: set by a card, left as it is by a line.
  const [drawn, setDrawn] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  // A drawer opening docks over the lower viewport, so the tree is brought to the top above it.
  const drawerOpen = drawn !== null;
  useEffect(() => {
    if (drawerOpen) section.current?.scrollIntoView({ block: "start" });
  }, [drawerOpen]);
  /** Gives focus back to a table's card, where the drawer opened from. */
  const focusCard = useCallback((name: string) => {
    window.setTimeout(() => section.current?.querySelector<HTMLElement>(`button[data-table="${CSS.escape(name)}"]`)?.focus());
  }, []);
  const closeDrawer = useCallback(() => {
    if (drawn !== null) focusCard(drawn);
    setDrawn(null);
    setSelected((was) => (was !== null && was.startsWith("table:") ? null : was));
  }, [drawn, focusCard]);

  const levels = levelsOf(tree, opened);
  const places = placesOf(tree, levels);
  const shown = [...places.keys()];

  if (tree.roots.length === 0)
    return <p className="mt-6 text-sm text-muted-foreground">This schema has no tables.</p>;

  const toggle = (name: string) => {
    const next = new Set(opened);
    if (!next.delete(name)) next.add(name);
    setOpened(next);
    // Folding a table over the selection or the pointed line lets them go.
    const remaining = levelsOf(tree, next);
    if (!inView(selected, remaining)) setSelected(null);
    if (drawn !== null && !inView(key("table", drawn), remaining)) setDrawn(null);
    setHovered(null);
  };
  const pick = (next: string) => setSelected(next === selected ? null : next);
  const pickTable = (name: string) => {
    pick(key("table", name));
    const closing = key("table", name) === selected;
    setDrawn(closing ? null : name);
    if (closing) focusCard(name);
  };

  const last = levels.at(-1)!;
  const width = (levels.length - 1) * (CARD_WIDTH + GUTTER) + CARD_WIDTH + (last.some((name) => tree.tables.get(name)!.children.length > 0) ? GUTTER : 0);
  const height = Math.max(...[...places.values()].map((place) => place.y)) + CARD_HEIGHT;

  const lines = shown.flatMap((name) => {
    const parent = tree.tables.get(name)!;
    return opened.has(name) ? parent.children.map((child) => ({ parent, child: tree.tables.get(child)! })) : [];
  });
  const explains = ({ parent, child }: (typeof lines)[number]) => `Each ${child.title} row belongs to one ${parent.title} row.`;
  const line = lines.find((entry) => key("line", entry.child.name) === selected);

  return (
    <section aria-label="Tables" className={cn("mt-6 scroll-mt-24", drawerOpen && "pb-[45vh]")} ref={section} data-testid="schema-tree">
      <div className="overflow-x-auto pb-2">
        <div className="relative" style={{ width, height }}>
          <svg className="pointer-events-none absolute inset-0" height={height} width={width}>
            {shown.map((name, index) => {
              const table = tree.tables.get(name)!;
              if (opened.has(name) || table.children.length === 0) return null;
              const from = places.get(name)!;
              const { x0 } = origin(from);
              return (
                <g aria-hidden="true" key={name}>
                  <linearGradient gradientUnits="userSpaceOnUse" id={`fade-${index}`} x1={x0} x2={x0 + STUB_LENGTH} y1="0" y2="0">
                    <stop offset="0" style={{ stopColor: "var(--mc-grey-mid)", stopOpacity: 0.7 }} />
                    <stop offset="1" style={{ stopColor: "var(--mc-grey-mid)", stopOpacity: 0 }} />
                  </linearGradient>
                  {table.children.map((child, i) => (
                    <path d={stub(from, i, table.children.length)} data-stub={child} fill="none" key={child} stroke={`url(#fade-${index})`} strokeWidth={1.5} />
                  ))}
                </g>
              );
            })}
            {lines.map((entry) => {
              const id = key("line", entry.child.name);
              const d = curve(places.get(entry.parent.name)!, places.get(entry.child.name)!);
              const state = id === selected ? "selected" : id === hovered ? "hovered" : "opened";
              return (
                <g key={id}>
                  <path
                    className={cn(
                      "fill-none",
                      state === "selected" && "stroke-mc-line-accent",
                      state === "hovered" && "stroke-mc-ink-accent",
                      state === "opened" && "stroke-mc-blue-mid"
                    )}
                    d={d}
                    data-line={entry.child.name}
                    data-state={state}
                    strokeWidth={state === "selected" ? 3 : state === "hovered" ? 2 : 1.5}
                  />
                  <Tooltip label={explains(entry)}>
                    <path
                      aria-pressed={id === selected}
                      className="cursor-pointer fill-none stroke-transparent outline-none"
                      d={d}
                      data-line-target={entry.child.name}
                      role="button"
                      strokeWidth={16}
                      style={{ pointerEvents: "stroke" }}
                      tabIndex={0}
                      onBlur={() => setHovered(null)}
                      onClick={() => pick(id)}
                      onFocus={() => setHovered(id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          pick(id);
                        }
                      }}
                      onPointerEnter={() => setHovered(id)}
                      onPointerLeave={() => setHovered(null)}
                    />
                  </Tooltip>
                </g>
              );
            })}
          </svg>
          {shown.map((name) => {
            const table = tree.tables.get(name)!;
            const place = places.get(name)!;
            const isOpened = opened.has(name);
            const count = table.children.length;
            return (
              <div className="absolute" key={name} style={{ left: place.x, top: place.y, width: CARD_WIDTH, height: CARD_HEIGHT }}>
                <TableCard opened={isOpened} selected={selected === key("table", name)} table={table} onSelect={() => pickTable(name)} />
                {count > 0 && (
                  <button
                    aria-expanded={isOpened}
                    aria-label={`${isOpened ? "Fold" : "Open"} the ${count} child ${count === 1 ? "table" : "tables"} of ${table.title}`}
                    className={cn("group absolute top-0 cursor-pointer border-0 bg-transparent p-0 focus-visible:bg-current focus-visible:outline-hidden", isOpened ? "text-mc-ink-accent" : "text-mc-ink-secondary")}
                    data-arrow={name}
                    data-opened={isOpened}
                    style={{ left: CARD_WIDTH, width: TAB_WIDTH, height: CARD_HEIGHT, clipPath: TAB_SHAPE }}
                    type="button"
                    onClick={() => toggle(name)}
                  >
                    {/* The fill is a chevron of its own, so focus shows the button's colour as a ring around it inside the clip. */}
                    <span
                      className={cn(
                        "absolute inset-0 flex items-center justify-center pr-2.5 text-sm font-semibold tabular-nums group-hover:brightness-95 group-focus-visible:inset-[2px]",
                        isOpened ? "bg-mc-tint-blue-fill" : "bg-mc-tint-grey-fill"
                      )}
                      data-tab-fill
                      style={{ clipPath: TAB_SHAPE }}
                    >
                      {count}
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {line && (
        <p className="mt-2 text-sm" role="status">
          {explains(line)}
        </p>
      )}
      {drawn !== null && <TableDrawer frame={frame} key={drawn} paperIds={paperIds} table={tree.tables.get(drawn)!} onClose={closeDrawer} />}
    </section>
  );
}
