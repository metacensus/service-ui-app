import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Tooltip } from "@metacensus/library-ui";

import { useClock, useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { FrameRead } from "../../data/api-schema";
import { between, CARD_HEIGHT, curve, initialOpened, layoutOf, MARGIN, origin, sizeOf, STUB_LENGTH, stub, type Place } from "../../model/schemaLayout";
import { recordTreeOf } from "../../model/schemaRecords";
import { CARD_WIDTH } from "../../model/strip";
import { TableCard } from "./TableCard";
import { TableDrawer } from "./TableDrawer";

/** How long a toggle's motion takes, in ms. */
const MOTION = 200;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

const key = (kind: "table" | "line", name: string) => `${kind}:${name}`;

/** Whether the table, or the line to it, is among the `shown`. */
const inView = (selection: string | null, shown: Map<string, Place>) =>
  selection !== null && [...shown.keys()].some((name) => selection === key("table", name) || selection === key("line", name));

/** A frame's tables over the shown papers as a record tree drilled left to right; a card or a line is selected by a click. */
/** `header` is the page line above the tree: an expanded drawer takes the view below it. */
export function SchemaTree({
  frame,
  paperIds,
  header,
  topicId,
  runId,
}: {
  frame: FrameRead;
  paperIds: ReadonlySet<string>;
  header?: RefObject<HTMLElement | null>;
  topicId: string;
  runId: string;
}) {
  const tree = useMemo(() => recordTreeOf(frame, paperIds), [frame, paperIds]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => initialOpened(tree));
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
  // The card the drawer shows, its outline and margin with it, is scrolled into view inside the canvas alone, so the
  // page's one scroll is the tree's to the top.
  const canvas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = canvas.current;
    const outline = drawn === null ? undefined : view?.querySelector(`[data-card="${CSS.escape(drawn)}"] [data-outline]`);
    if (!view || !outline) return;
    const shown = view.getBoundingClientRect();
    const card = outline.getBoundingClientRect();
    /** The least scroll along one axis that brings `start` to `end`, each `MARGIN` out, into a box `size` long. */
    const nearest = (scroll: number, start: number, end: number, size: number) =>
      Math.min(Math.max(scroll, scroll + end + MARGIN - size), scroll + start - MARGIN);
    view.scrollTo({
      left: nearest(view.scrollLeft, card.left - shown.left, card.right - shown.left, view.clientWidth),
      top: nearest(view.scrollTop, card.top - shown.top, card.bottom - shown.top, view.clientHeight),
    });
  }, [drawn]);
  /** Gives focus back to a table's card, where the drawer opened from. */
  const focusCard = useCallback((name: string) => {
    window.setTimeout(() => section.current?.querySelector<HTMLElement>(`button[data-table="${CSS.escape(name)}"]`)?.focus());
  }, []);
  const closeDrawer = useCallback(() => {
    if (drawn !== null) focusCard(drawn);
    setDrawn(null);
    setSelected((was) => (was !== null && was.startsWith("table:") ? null : was));
  }, [drawn, focusCard]);

  // The places drawn now, at `t` of the motion from `from` toward the layout's. Cards, lines and stubs all draw from
  // them, so every line meets its cards on every frame.
  const [now, setNow] = useState(() => {
    const places = layoutOf(tree, opened);
    return { places, from: places, t: 1 };
  });
  const { places } = now;
  const motion = useRef({ from: places, to: places });
  const clock = useClock(MOTION, (elapsed) => {
    const { from, to } = motion.current;
    const t = easeOut(elapsed / MOTION);
    setNow({ places: between(tree, from, to, t), from, t });
  });
  const reduced = useReducedMotion();

  if (tree.roots.length === 0)
    return <p className="mt-6 text-sm text-muted-foreground">This schema has no tables.</p>;

  const toggle = (name: string) => {
    const next = new Set(opened);
    if (!next.delete(name)) next.add(name);
    setOpened(next);
    const to = layoutOf(tree, next);
    // A toggle mid-motion starts from where things are.
    motion.current = { from: places, to };
    if (reduced) setNow({ places: to, from: to, t: 1 });
    else {
      clock.seek(0);
      clock.play();
    }
    // Folding a table over the selection or the pointed line lets them go.
    if (!inView(selected, to)) setSelected(null);
    if (drawn !== null && !inView(key("table", drawn), to)) setDrawn(null);
    setHovered(null);
  };
  const pick = (next: string) => setSelected(next === selected ? null : next);
  const pickTable = (name: string) => {
    pick(key("table", name));
    const closing = key("table", name) === selected;
    setDrawn(closing ? null : name);
    if (closing) focusCard(name);
  };

  const { width, height } = sizeOf(tree, opened, places);
  const shown = [...places.keys()];
  const lines = shown.flatMap((name) => {
    const parent = tree.tables.get(name)!;
    return opened.has(name) ? parent.children.map((child) => ({ parent, child: tree.tables.get(child)! })) : [];
  });
  const explains = ({ parent, child }: (typeof lines)[number]) => `Each ${child.title} row belongs to one ${parent.title} row.`;
  const line = lines.find((entry) => key("line", entry.child.name) === selected);

  return (
    <section aria-label="Tables" className={cn("group mt-6 scroll-mt-24", drawerOpen && "pb-(--schema-drawer)")} ref={section} data-testid="schema-tree">
      {/* The tree's top sits 6rem down when brought to the top (`scroll-mt-24`), and the page's foot leaves the legend
          7rem (its `pb-28`), so the canvas fits between them, and above the drawer while one is open; it always
          holds a card and its margin, 6rem. */}
      <div className={cn(
          "overflow-auto group-has-[[data-expanded]]:invisible",
          drawerOpen ? "max-h-[max(calc(100vh_-_var(--schema-drawer)_-_13rem),6rem)]" : "max-h-[max(calc(100vh-13rem),6rem)]"
        )} data-testid="schema-canvas" ref={canvas}>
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
            const place = places.get(name)!;
            return (
              <div
                className="absolute"
                data-card={name}
                key={name}
                // A card arriving fades in as it moves.
                style={{ left: place.x, top: place.y, width: CARD_WIDTH, height: CARD_HEIGHT, opacity: now.from.has(name) ? 1 : now.t }}
              >
                <TableCard opened={opened.has(name)} selected={selected === key("table", name)} table={tree.tables.get(name)!} onSelect={() => pickTable(name)} onToggle={() => toggle(name)} />
              </div>
            );
          })}
        </div>
      </div>
      {line && (
        <p className="mt-2 text-sm group-has-[[data-expanded]]:invisible" role="status">
          {explains(line)}
        </p>
      )}
      {drawn !== null && (
        <TableDrawer
          frame={frame}
          key={drawn}
          header={header}
          paperIds={paperIds}
          runId={runId}
          table={tree.tables.get(drawn)!}
          topicId={topicId}
          tree={tree}
          onClose={closeDrawer}
        />
      )}
    </section>
  );
}
