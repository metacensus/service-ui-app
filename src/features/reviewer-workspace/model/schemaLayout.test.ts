import { describe, expect, it } from "vitest";

import type { RecordTree } from "./schemaRecords";
import { CARD_WIDTH } from "./strip";
import { between, CARD_HEIGHT, curve, GUTTER, initialOpened, layoutOf, MARGIN, OPEN_CAP, ROW_GAP, sizeOf } from "./schemaLayout";

/** A tree from each table's children; a name no list holds is a root. */
const treeOf = (children: Record<string, string[]>): RecordTree => {
  const names = new Set([...Object.keys(children), ...Object.values(children).flat()]);
  const parentOf = (name: string) => Object.keys(children).find((parent) => children[parent]!.includes(name));
  const tables = new Map(
    [...names].map((name) => [name, { name, title: name, parent: parentOf(name), children: children[name] ?? [], rows: 0, columns: [], tickWidth: 3 }])
  );
  return { tables, roots: [...names].filter((name) => parentOf(name) === undefined) };
};

const S = CARD_WIDTH + GUTTER;
const tree = treeOf({ a: ["a1", "a2"], a1: ["a11", "a12", "a13"], b: ["b1"] });
const ALL = ["a", "a1", "b"];
const placesOf = (opened: string[]) => layoutOf(tree, new Set(opened));
const ys = (opened: string[]) => Object.fromEntries([...placesOf(opened)].map(([name, place]) => [name, place.y]));

describe("layoutOf", () => {
  it("places a tree of three uneven levels from its children up", () => {
    const places = placesOf(ALL);
    expect(Object.fromEntries([...places].map(([name, { x, y }]) => [name, [x, y]]))).toEqual({
      a: [16, 136],
      a1: [S + 16, 96],
      a2: [S + 16, 176],
      a11: [2 * S + 16, 16],
      a12: [2 * S + 16, 96],
      a13: [2 * S + 16, 176],
      b: [16, 256],
      b1: [S + 16, 256],
    });
  });

  it("shows the roots and the children of each opened table, none under a folded one, in the tree's order", () => {
    expect([...placesOf([]).keys()]).toEqual(["a", "b"]);
    expect([...placesOf(["a1", "b"]).keys()]).toEqual(["a", "b", "b1"]);
    expect([...placesOf(ALL).keys()]).toEqual(["a", "a1", "a11", "a12", "a13", "a2", "b", "b1"]);
  });

  it("packs a folded subtree up against what is above it", () => {
    expect(ys(["a", "a1"]).b).toBe(216);
    expect(ys(["a", "b"])).toEqual({ a1: 16, a2: 96, a: 56, b: 176, b1: 176 });
  });

  it("centres every opened parent on its first and last child", () => {
    const places = placesOf(ALL);
    for (const name of ALL) {
      const children = tree.tables.get(name)!.children;
      expect(places.get(name)!.y).toBe((places.get(children[0]!)!.y + places.get(children.at(-1)!)!.y) / 2);
    }
  });

  it("keeps the cards of one level a card and a gap apart", () => {
    const byLevel = new Map<number, number[]>();
    for (const { x, y } of placesOf(ALL).values()) byLevel.set(x, [...(byLevel.get(x) ?? []), y]);
    for (const level of byLevel.values()) {
      const sorted = level.sort((p, q) => p - q);
      sorted.slice(1).forEach((y, i) => expect(y - sorted[i]!).toBeGreaterThanOrEqual(CARD_HEIGHT + ROW_GAP));
    }
  });

  it("sets a root below the top margin when its children span above it", () => {
    const places = placesOf(ALL);
    expect(places.get("a")!.y).toBeGreaterThan(MARGIN);
    expect(Math.min(...[...places.values()].map(({ y }) => y))).toBe(MARGIN);
  });

  it("holds every card of the root subtrees before the toggled table's own, which moves where its contour changes", () => {
    const leaves = (parent: string, count: number) => Array.from({ length: count }, (_, i) => `${parent}_${i}`);
    const deep = treeOf({ a: ["a1"], a1: ["a11", "a12", "a13", "a14"], a11: leaves("a11", 5), b: ["b1", "b2"], b2: leaves("b2", 6) });
    const shut = layoutOf(deep, new Set(["a", "a1", "a11", "b"]));
    const open = layoutOf(deep, new Set(["a", "a1", "a11", "b", "b2"]));
    for (const name of ["a", "a1", "a11", "a12", "a13", "a14", ...leaves("a11", 5)]) expect(open.get(name)).toEqual(shut.get(name));
    // b2's leaves meet a11's at their depth, so b's subtree moves down against a's.
    expect(open.get("b1")!.y).toBeGreaterThan(shut.get("b1")!.y);
  });

  it("sizes the canvas to its cards, their tabs and a folded parent's stubs, with a margin round them", () => {
    const { width, height } = sizeOf(tree, new Set(ALL), placesOf(ALL));
    expect(width).toBe(2 * S + 16 + CARD_WIDTH + MARGIN);
    expect(height).toBe(256 + CARD_HEIGHT + MARGIN);
    expect(sizeOf(tree, new Set(), placesOf([])).width).toBe(16 + CARD_WIDTH + 52 + 56 + MARGIN);
  });

  it("ends a line on the middle of its child's left edge", () => {
    const places = placesOf(ALL);
    const a12 = places.get("a12")!;
    expect(curve(places.get("a1")!, a12)).toMatch(new RegExp(` ${a12.x} ${a12.y + CARD_HEIGHT / 2}$`));
  });
});

describe("initialOpened", () => {
  const fan = (root: string, count: number, under: number) => {
    const children: Record<string, string[]> = { [root]: Array.from({ length: count }, (_, i) => `${root}${i}`) };
    for (const child of children[root]!) children[child] = Array.from({ length: under }, (_, i) => `${child}_${i}`);
    return children;
  };

  it("opens every table of a tree within the cap", () => {
    expect(initialOpened(tree)).toEqual(new Set(ALL));
  });

  it("opens whole levels only, stopping at the first that would pass the cap", () => {
    // A root, four children and six under each: 29 tables, so the root opens and the four stay folded.
    expect(initialOpened(treeOf(fan("r", 4, 6)))).toEqual(new Set(["r"]));
  });

  it("opens nothing when the roots alone pass the cap", () => {
    const roots = Object.fromEntries(Array.from({ length: OPEN_CAP + 1 }, (_, i) => [`r${i}`, [`r${i}c`]]));
    const many = treeOf(roots);
    expect(many.roots).toHaveLength(OPEN_CAP + 1);
    expect(initialOpened(many)).toEqual(new Set());
  });
});

describe("between", () => {
  const from = placesOf(ALL);
  const to = placesOf(["a", "b"]);

  it("starts where the motion starts, ends where it ends, and passes between", () => {
    expect(between(tree, from, to, 0).get("a")).toEqual(from.get("a"));
    expect(between(tree, from, to, 1)).toEqual(to);
    expect(between(tree, from, to, 0.5).get("a")).toEqual({ x: 16, y: (136 + 56) / 2 });
  });

  it("leaves an unchanged card exactly where it is, and drops a card that goes", () => {
    const mid = between(tree, from, to, 0.5);
    expect(mid.get("a1")!.x).toBe(from.get("a1")!.x);
    expect(mid.has("a11")).toBe(false);
  });

  it("starts a newly shown card at its own x on its parent's y", () => {
    const start = between(tree, to, from, 0).get("a12")!;
    expect(start).toEqual({ x: from.get("a12")!.x, y: to.get("a1")!.y });
  });

  it("starts a card whose parent also arrives on its nearest ancestor's y", () => {
    // a reopens with a1 still opened, so a1's children arrive with it.
    const folded = placesOf(["a1", "b"]);
    const start = between(tree, folded, from, 0);
    expect(start.get("a11")).toEqual({ x: from.get("a11")!.x, y: folded.get("a")!.y });
    expect(start.get("a1")!.y).toBe(folded.get("a")!.y);
  });
});
