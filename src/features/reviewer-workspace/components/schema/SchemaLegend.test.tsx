import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { runTerms } from "@metacensus/library-ui";

import type { FrameRead } from "../../data/api-schema";
import { SchemaLegend } from "./SchemaLegend";
import { COLUMN_KINDS } from "./kinds";
import { OUTLINE_STROKE, TableOutline } from "./TableCard";

const frame = (version: string, sha256: string, paperIds: string[]): FrameRead => ({
  sha256,
  version,
  summary: { field_count: 0, top_n: 10, fields: [] },
  groups: [],
  forms: new Map(),
  terms: runTerms({ vocabularies: [] }),
  paperIds,
  entities: [],
  results: [],
});

const render = (frames: FrameRead[], shown: FrameRead) =>
  renderToString(<SchemaLegend frames={frames} frame={shown} onSelect={() => undefined} />);

describe("SchemaLegend", () => {
  const a = frame("s001", "sha256:11fa67f9aa", ["p1"]);
  const b = frame("s002", "sha256:3f9a1c7e55", ["p2", "p3"]);

  it("keys every column kind and the hollow tick in words", () => {
    const html = render([a], a);
    for (const { label, className } of Object.values(COLUMN_KINDS)) {
      expect(html).toContain(label);
      expect(html).toContain(className);
    }
    expect(html).toContain("never filled");
  });

  it("shows a lone schema's version and digest as a line, with no choice", () => {
    const html = render([a], a);
    expect(html).toContain("s001 · 11fa67f9");
    expect(html).not.toContain("<button");
  });

  it("names the shown schema on the trigger that chooses among several", () => {
    const html = render([a, b], b);
    expect(html).toContain("<button");
    expect(html).toContain("s002 · 3f9a1c7e");
  });

  it("keys a table and an expanded table, each drawn by the outline the cards draw, with its words", () => {
    const html = render([a], a);
    expect(html).toContain('data-table-key="table"');
    expect(html).toContain('data-table-key="expanded"');
    expect(html).toContain("expanded table: its child tables are shown");
    // The legend's drawings are the shared component's, at the tabbed outline's path.
    const outline = renderToString(<TableOutline tabbed width={40} />);
    expect(html).toContain(/ d="[^"]+"/.exec(outline)![0]);
  });

  it("strokes each key's outline in the classes the cards export for that state", () => {
    const html = render([a], a);
    const key = (name: string) => new RegExp(`data-table-key="${name}".*?</li>`).exec(html)![0];
    expect(key("table")).toContain(OUTLINE_STROKE.rest);
    expect(key("expanded")).toContain(OUTLINE_STROKE.opened);
  });

  it("sticks within its box, never fixed to the viewport", () => {
    const html = render([a], a);
    const classes = /<aside[^>]*class="([^"]*)"/.exec(html)![1].split(/\s+/);
    expect(classes).toContain("sticky");
    expect(classes).not.toContain("fixed");
  });
});
