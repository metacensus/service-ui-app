import type { RecordTree } from "./schemaRecords";
import { CARD_WIDTH } from "./strip";

/** A card's height, which no content changes. */
export const CARD_HEIGHT = 64;
/** The tab's width, point included; it stands against its card's right edge. */
export const TAB_WIDTH = 52;
/** The room between two levels: the tab, its count, and the lines. */
export const GUTTER = 144;
/** The least room between two cards of one level. */
export const ROW_GAP = 16;
/** How far a folded parent's stubs reach before they fade out. */
export const STUB_LENGTH = 56;
/** The room around the tree, which holds the widest outline and a focus ring whole at every edge. */
export const MARGIN = 16;
/** The most tables the tree opens to on first load. */
export const OPEN_CAP = 25;

export type Place = { x: number; y: number };

/** A laid-out subtree, its top at 0: each table's y in the tree's order, and its cards' top and bottom at each depth from its own. */
type Subtree = { ys: Map<string, number>; contour: { top: number; bottom: number }[] };

/**
 * Stacks subtrees in order, each pushed down from the top only as far as clears those above it by `ROW_GAP` at every
 * depth they share, so the stack's top is its first subtree's and a subtree never moves for one after it.
 */
function stack(subtrees: Subtree[]): Subtree {
  const stacked: Subtree = { ys: new Map(), contour: [] };
  for (const { ys, contour } of subtrees) {
    const offset = Math.max(0, ...contour.map((level, depth) => (stacked.contour[depth] ? stacked.contour[depth].bottom + ROW_GAP - level.top : 0)));
    for (const [name, y] of ys) stacked.ys.set(name, y + offset);
    contour.forEach(({ top, bottom }, depth) => {
      const was = stacked.contour[depth];
      stacked.contour[depth] = { top: Math.min(was?.top ?? Infinity, top + offset), bottom: Math.max(was?.bottom ?? -Infinity, bottom + offset) };
    });
  }
  return stacked;
}

/** A table's subtree: a leaf where it is folded or childless, else its children stacked with it centred on them. */
function subtreeOf(tree: RecordTree, opened: ReadonlySet<string>, name: string): Subtree {
  const children = tree.tables.get(name)!.children;
  if (!opened.has(name) || children.length === 0) return { ys: new Map([[name, 0]]), contour: [{ top: 0, bottom: CARD_HEIGHT }] };
  const stacked = stack(children.map((child) => subtreeOf(tree, opened, child)));
  const y = (stacked.ys.get(children[0]!)! + stacked.ys.get(children.at(-1)!)!) / 2;
  // The table goes before its children, so the places run in the tree's order.
  return { ys: new Map([[name, y], ...stacked.ys]), contour: [{ top: y, bottom: y + CARD_HEIGHT }, ...stacked.contour] };
}

const depthOf = (tree: RecordTree, name: string) => {
  let depth = 0;
  for (let parent = tree.tables.get(name)!.parent; parent !== undefined; parent = tree.tables.get(parent)!.parent) depth++;
  return depth;
};

/** The canvas that holds `places`: every card, its tab, and a folded parent's stubs, with `MARGIN` on every side. */
export function sizeOf(tree: RecordTree, opened: ReadonlySet<string>, places: Map<string, Place>) {
  let width = 0;
  let height = 0;
  for (const [name, { x, y }] of places) {
    const tab = tree.tables.get(name)!.children.length === 0 ? 0 : TAB_WIDTH + (opened.has(name) ? 0 : STUB_LENGTH);
    width = Math.max(width, x + CARD_WIDTH + tab + MARGIN);
    height = Math.max(height, y + CARD_HEIGHT + MARGIN);
  }
  return { width, height };
}

/**
 * The shown tables' places, left to right by depth and laid out from the children up: an opened table sits centred on
 * its children, and the roots stack as siblings under no card. Toggling a table holds every card of the root subtrees
 * before its own; a subtree whose contour changes moves as one against those above it.
 */
export function layoutOf(tree: RecordTree, opened: ReadonlySet<string>): Map<string, Place> {
  const stacked = stack(tree.roots.map((root) => subtreeOf(tree, opened, root)));
  return new Map([...stacked.ys].map(([name, y]) => [name, { x: MARGIN + depthOf(tree, name) * (CARD_WIDTH + GUTTER), y: MARGIN + y }]));
}

/**
 * The tables opened on first load: breadth-first from the roots, each level's parents opened together while their
 * children keep the shown tables at `OPEN_CAP` or fewer; the first level that does not fit, and every one after it,
 * stays folded.
 */
export function initialOpened(tree: RecordTree): Set<string> {
  const opened = new Set<string>();
  let shown = tree.roots.length;
  for (let level = tree.roots; ; ) {
    const parents = level.filter((name) => tree.tables.get(name)!.children.length > 0);
    const children = parents.flatMap((name) => tree.tables.get(name)!.children);
    if (children.length === 0 || shown + children.length > OPEN_CAP) return opened;
    for (const name of parents) opened.add(name);
    shown += children.length;
    level = children;
  }
}

/**
 * The places at `t`, from 0 to 1, of the motion from `from` to `to`: a table in both moves between them, and one newly
 * shown starts at its own x on the y its nearest ancestor has in `from`. A table only in `from` has gone.
 */
export function between(tree: RecordTree, from: Map<string, Place>, to: Map<string, Place>, t: number): Map<string, Place> {
  return new Map(
    [...to].map(([name, end]) => {
      let ancestor = tree.tables.get(name)!.parent;
      while (ancestor !== undefined && !from.has(ancestor)) ancestor = tree.tables.get(ancestor)!.parent;
      const start = from.get(name) ?? { x: end.x, y: ancestor === undefined ? end.y : from.get(ancestor)!.y };
      return [name, { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }];
    })
  );
}

/** Where a parent's lines and stubs begin: at its tab's point, level with the middle of its card. */
export const origin = (from: Place) => ({ x0: from.x + CARD_WIDTH + TAB_WIDTH, y0: from.y + CARD_HEIGHT / 2 });

/** A curve from a parent's tab to the middle of a child's left edge. */
export function curve(from: Place, to: Place): string {
  const { x0, y0 } = origin(from);
  const x1 = to.x;
  const y1 = to.y + CARD_HEIGHT / 2;
  const mid = (x0 + x1) / 2;
  return `M${x0} ${y0} C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`;
}

/** A short curve leaving a folded parent's tab, fanned out by its place among `count` children. */
export function stub(from: Place, index: number, count: number): string {
  const { x0, y0 } = origin(from);
  const y1 = y0 + (index - (count - 1) / 2) * 10;
  return `M${x0} ${y0} C${x0 + STUB_LENGTH / 2} ${y0} ${x0 + STUB_LENGTH / 2} ${y1} ${x0 + STUB_LENGTH} ${y1}`;
}
