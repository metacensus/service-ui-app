import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { FrameRead } from "../../data/api-schema";
import type { SchemaGroup } from "../../types";
import { SchemaTree } from "./SchemaTree";

const group = (name: string, depth: number): SchemaGroup => ({ name, title: name, depth, fields: [], vocabularies: [], labels: [] });
const frameOf = (groups: SchemaGroup[]): FrameRead => ({
  sha256: "sha256:a1",
  version: "v1",
  summary: { field_count: 0, top_n: 10, fields: [] },
  groups,
  forms: new Map(),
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

  it("gives a folded parent an arrow with its count of child tables and a dim stub to each, and a childless table none", () => {
    expect(html).toMatch(/aria-expanded="false"[^>]*data-arrow="batch"/);
    expect(html).toContain("Open the 1 child table of batch");
    expect(html).toContain('data-stub="trial"');
    expect(html).not.toContain('data-arrow="site"');
    expect(html).not.toContain("data-line=");
  });

  it("shows no plus, minus or caret", () => {
    expect(html).not.toMatch(/[+−]|caret|chevron/i);
  });

  it("says when the frame holds no table", () => {
    expect(render([])).toContain("This schema has no tables.");
  });
});
