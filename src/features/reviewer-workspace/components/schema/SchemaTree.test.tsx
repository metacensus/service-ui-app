import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { FrameRead } from "../../data/api-schema";
import type { SchemaGroup } from "../../types";
import { levelsOf, recordTreeOf } from "../../model/schemaRecords";
import { SchemaTree, placesOf } from "./SchemaTree";
import { CARD_WIDTH } from "../../model/strip";
import { CARD_HEIGHT } from "./TableCard";

const group = (name: string, depth: number): SchemaGroup => ({ name, title: name, depth, fields: [], vocabularies: [], labels: [] });
const frameOf = (groups: SchemaGroup[]): FrameRead => ({
  sha256: "sha256:a1",
  version: "v1",
  summary: { field_count: 0, top_n: 10, fields: [] },
  groups,
  forms: new Map(),
  currentId: (_vocabulary: string, id: string) => id,
  paperIds: [],
  entities: [],
  results: [],
});
const render = (groups: SchemaGroup[]) => renderToString(<SchemaTree frame={frameOf(groups)} paperIds={new Set()} />);

describe("SchemaTree", () => {
  const html = render([group("batch", 0), group("trial", 1), group("sample", 2), group("site", 0)]);

  it("lands on the root tables only", () => {
    expect(html).toContain('data-table="batch"');
    expect(html).toContain('data-table="site"');
    expect(html).not.toContain('data-table="trial"');
  });

  it("gives a folded parent a tab with its count of child tables and a dim stub to each, and a childless table none", () => {
    expect(html).toMatch(/aria-expanded="false"[^>]*data-tab="batch"/);
    expect(html).toContain("Open the 1 child table of batch");
    expect(html).toContain('data-stub="trial"');
    expect(html).not.toContain('data-tab="site"');
    expect(html).not.toContain("data-line=");
  });

  it("draws a folded parent's tab as a grey chevron holding the count, with no glyph", () => {
    const start = html.indexOf('data-tab="batch"');
    const tab = html.slice(html.lastIndexOf("<button", start), html.indexOf("</button>", start));
    expect(tab).toContain("clip-path:polygon(0 0, 76% 0, 100% 50%, 76% 100%, 0 100%)");
    expect(tab).toContain("bg-mc-tint-grey-fill");
    expect(tab).toContain("text-mc-ink-secondary");
    expect(tab).toContain('aria-expanded="false"');
    expect(tab).toContain(">1<");
    expect(tab).not.toContain("<svg");
    for (const glyph of ["+", "−", "▸", "▾", "⌄"]) expect(tab).not.toContain(glyph);
  });

  it("says when the frame holds no table", () => {
    expect(render([])).toContain("This schema has no tables.");
  });
});

describe("placesOf", () => {
  const tree = recordTreeOf(
    frameOf([group("a", 0), group("a1", 1), group("a2", 1), group("b", 0), group("b1", 1), group("b2", 1), group("b21", 2)]),
    new Set()
  );
  const places = (opened: string[]) => placesOf(tree, levelsOf(tree, new Set(opened)));

  it("puts each level in its own x, to the right of the one before", () => {
    const placed = places(["a", "b", "b2"]);
    expect(placed.get("a")!.x).toBe(0);
    expect(placed.get("a1")!.x).toBeGreaterThan(CARD_WIDTH);
    expect(placed.get("b21")!.x).toBeGreaterThan(placed.get("b2")!.x + CARD_WIDTH);
  });

  it("keeps the children of two opened parents in one level from overlapping, each group no higher than its parent", () => {
    const placed = places(["a", "b"]);
    const ys = ["a1", "a2", "b1", "b2"].map((name) => placed.get(name)!.y);
    ys.slice(1).forEach((y, i) => expect(y - ys[i]!).toBeGreaterThanOrEqual(CARD_HEIGHT));
    expect(placed.get("b1")!.y).toBeGreaterThanOrEqual(placed.get("b")!.y);
  });
});
