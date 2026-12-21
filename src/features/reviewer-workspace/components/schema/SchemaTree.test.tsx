import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { recordTreeOf } from "../../model/schemaRecords";
import type { SchemaGroup } from "../../types";
import { SchemaTree } from "./SchemaTree";

const group = (name: string, depth: number): SchemaGroup => ({ name, title: name, depth, fields: [], vocabularies: [], labels: [] });
const render = (groups: SchemaGroup[]) => renderToString(<SchemaTree tree={recordTreeOf(groups, [], new Set())} />);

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
