import { describe, expect, it } from "vitest";
import { routeSchemaLinks, type Rect, type SchemaLinksLayout } from "./schemaLinks";

type Point = [number, number];

/** Points along path data of absolute M, L, Q and C commands. */
function sample(d: string, steps = 40): Point[] {
  const tokens = d.replace(/,/g, " ").trim().split(/\s+/);
  const points: Point[] = [];
  let at: Point = [0, 0];
  let command = "";
  const read = (): Point => [Number(tokens.shift()), Number(tokens.shift())];
  while (tokens.length) {
    if (/^[MLQC]$/.test(tokens[0])) command = tokens.shift()!;
    const controls = command === "C" ? [read(), read()] : command === "Q" ? [read()] : [];
    const end = read();
    const hull = [at, ...controls, end];
    for (let step = command === "M" ? steps : 1; step <= steps; step++) {
      let level = hull;
      const t = step / steps;
      while (level.length > 1) {
        level = level.slice(1).map((p, i): Point => [
          level[i][0] + (p[0] - level[i][0]) * t,
          level[i][1] + (p[1] - level[i][1]) * t,
        ]);
      }
      points.push(level[0]);
    }
    at = end;
  }
  return points;
}

const inside = ([x, y]: Point, rect: Rect) =>
  x > rect.left + 0.5 && x < rect.right - 0.5 && y > rect.top + 0.5 && y < rect.bottom - 0.5;

const rect = (left: number, top: number, width: number, height: number): Rect => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

// The `md` layout: groups 140 wide, a 50px gutter, nodes in two columns of 153 with a 13px gap.
const groups = [rect(0, 6, 140, 60), rect(0, 79, 140, 60), rect(0, 152, 140, 60)];
const column = rect(166, 0, 343, 600);
const detailCard = rect(541, 6, 300, 200);
const detailTitle = rect(561, 40, 200, 20);
const node = (col: 0 | 1, top: number) => rect(col === 0 ? 190 : 356, top, 153, 60);

/** Two vocabularies, the first ending on an odd row, then Schema fields. */
const headings = [rect(190, 6, 140, 14), rect(190, 32, 120, 16), rect(190, 207, 110, 16), rect(190, 386, 300, 14)];
const nodes = [
  node(0, 58), node(1, 58),
  node(0, 131),
  node(0, 233), node(1, 233),
  node(0, 306), node(1, 306),
  node(0, 410), node(1, 410),
  node(0, 483),
];

const layoutWith = (selected: number | null): SchemaLinksLayout => ({
  group: groups[1],
  column,
  nodes,
  headings,
  selected: selected === null ? null : { node: selected, card: detailCard, title: detailTitle },
});

describe("schema links", () => {
  it.each([
    ["no node is selected", null],
    ["a first-column node is selected", 3],
    ["a second-column node is selected", 4],
    ["the odd last row's node is selected", 2],
  ])("cross no box but their own two ends' when %s", (_, selected) => {
    const layout = layoutWith(selected);
    const links = routeSchemaLinks(layout);
    expect(links).toHaveLength(nodes.length + (selected === null ? 0 : 1));
    for (const link of links) {
      const ends = link.toDetail ? [nodes[link.node], detailCard] : [layout.group, nodes[link.node]];
      const boxes = [...groups, ...nodes, ...headings, detailCard].filter((box) => !ends.includes(box));
      for (const point of sample(link.d)) {
        for (const box of boxes) expect(inside(point, box), `${link.d} at ${point}`).toBe(false);
      }
    }
  });

  it.each([
    ["no node is selected", null],
    ["a first-column node is selected", 3],
    ["a second-column node is selected", 4],
  ])("keep to a gutter beside any row of nodes when %s", (_, selected) => {
    for (const link of routeSchemaLinks(layoutWith(selected))) {
      for (const [x, y] of sample(link.d)) {
        if (!nodes.some((box) => y > box.top + 0.5 && y < box.bottom - 0.5)) continue;
        const inGutter = (x >= groups[1].right && x <= 190) || (x >= column.right && x <= detailCard.left);
        expect(inGutter, `${link.d} at ${x},${y}`).toBe(true);
      }
    }
  });

  it("runs the two lines of a shared row gap in lanes that never meet", () => {
    // Node 3 leaves through the gap below it, which node 6 enters from above.
    const links = routeSchemaLinks(layoutWith(3));
    const leaving = sample(links.find((link) => link.toDetail)!.d);
    const entering = sample(links.find((link) => link.node === 6 && !link.toDetail)!.d);
    const gap = { top: nodes[3].bottom, bottom: nodes[6].top };
    const inGap = (points: Point[]) =>
      points.filter(([x, y]) => x >= 190 && x <= column.right && y > gap.top && y < gap.bottom);
    const leavingYs = inGap(leaving).map(([, y]) => y);
    const enteringYs = inGap(entering).map(([, y]) => y);
    expect(Math.max(...leavingYs)).toBeCloseTo(gap.top + (gap.bottom - gap.top) / 3);
    expect(Math.min(...enteringYs)).toBeCloseTo(gap.top + ((gap.bottom - gap.top) * 2) / 3);
  });

  it("draws nothing when the group has no nodes", () => {
    expect(routeSchemaLinks({ ...layoutWith(null), nodes: [] })).toEqual([]);
  });
});
