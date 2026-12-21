import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { GraphKind, GraphNode, MappingGraph as Graph } from "../../model/schemaMapping";
import { MappingGraph } from "./MappingGraph";

const node = (kind: GraphKind, name: string, over: Partial<GraphNode> = {}): GraphNode => ({
  key: `${kind[0]}:${name}`,
  kind,
  name,
  rows: 1,
  waiting: false,
  shared: 1,
  printed: [],
  ...over,
});
const graph: Graph = {
  wordings: [node("wording", "grade 3", { rows: 4, shared: 2 }), node("wording", "grade 4")],
  fields: [node("field", "label"), node("field", "label_alt")],
  values: [node("value", "Alpha"), node("value", "tiny", { waiting: true })],
  links: [
    { from: "w:grade 3", to: "f:label", rows: 3 },
    { from: "w:grade 3", to: "f:label_alt", rows: 1 },
    { from: "w:grade 4", to: "f:label", rows: 1 },
    { from: "f:label", to: "v:Alpha", rows: 4 },
    { from: "f:label_alt", to: "v:tiny", rows: 1 },
  ],
  reads: [
    { wording: "w:grade 3", field: "f:label", value: "v:Alpha" },
    { wording: "w:grade 3", field: "f:label_alt", value: "v:tiny" },
    { wording: "w:grade 4", field: "f:label", value: "v:Alpha" },
  ],
};
const render = (selected: string | null, pointed: string | null, g = graph) =>
  renderToString(<MappingGraph graph={g} pointed={pointed} selected={selected} onPoint={() => {}} onSelect={() => {}} />);
const stateOf = (html: string, key: string) => html.match(new RegExp(`data-node="${key}"[^>]*data-state="(\\w+)"`))?.[1] ?? html.match(new RegExp(`data-state="(\\w+)"[^>]*data-node="${key}"`))?.[1];

describe("MappingGraph", () => {
  it("heads each column with one word and a count with its unit", () => {
    const html = render(null, null);
    const text = html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Printed · 2 wordings");
    expect(text).toContain("Field · 2 fields");
    expect(text).toContain("Value · 2 values");
    // A caption in each gap, and each line says what it joins.
    expect(html.match(/>read from</g)).toHaveLength(2);
    expect(html).toContain("label read from grade 3 in 3 rows");
  });

  it("quotes a wording, marks a field with a diamond, and shows a waiting value with its mark", () => {
    const html = render(null, null);
    expect(html).toContain("“grade 3”");
    expect(html.match(/◆/g)).toHaveLength(2);
    expect(html).toContain("tiny: waiting for a value");
    expect(html).toContain("4 rows · 2 fields at once");
  });

  it("marks the selected box, keeps its path as it is and dims the rest", () => {
    const html = render("f:label_alt", null);
    expect(stateOf(html, "f:label_alt")).toBe("selected");
    expect(stateOf(html, "w:grade 3")).toBe("path");
    expect(stateOf(html, "v:tiny")).toBe("path");
    expect(stateOf(html, "f:label")).toBe("dim");
    expect(stateOf(html, "w:grade 4")).toBe("dim");
    expect(html).toContain('data-link="f:label_alt&gt;v:tiny" data-rows="1" data-state="path"');
    expect(html).toContain('data-link="w:grade 4&gt;f:label" data-rows="1" data-state="dim"');
  });

  it("traces a pointed path on top, through dimmed boxes, and adds nothing when it points at the selection", () => {
    const html = render("f:label_alt", "w:grade 4");
    expect(html).toMatch(/data-node="w:grade 4"[^>]*data-pointed="true"/);
    expect(html).toMatch(/data-node="f:label"[^>]*data-pointed="true"[^>]*data-state="dim"/);
    expect(html).toContain('data-pointed-link="w:grade 4&gt;f:label"');
    expect(html).not.toContain("data-pointed-link=\"f:label_alt");

    // Nor does pointing at another item of the selection.
    expect(render("f:label_alt", "w:grade 3")).not.toContain("data-pointed-link");

    const same = render("f:label_alt", "f:label_alt");
    expect(same).not.toContain("data-pointed-link");
    expect(same).not.toContain('data-pointed="true"');
  });

  it("leaves nothing dimmed where the selection is no part of the graph", () => {
    expect(render("f:id", null)).not.toContain('data-state="dim"');
  });

  it("shows a column's top 12 with +n more and a search once it holds more, for 300 wordings", () => {
    const wordings = Array.from({ length: 300 }, (_, i) => node("wording", `wording ${i}`, { rows: 300 - i }));
    const html = render(null, null, { ...graph, wordings });
    expect(html.match(/data-node="w:/g)).toHaveLength(12);
    expect(html).toContain("+<!-- -->288<!-- --> more");
    expect(html).toContain('aria-label="Search wordings"');
    expect(html).not.toContain('aria-label="Search fields"');
    expect(html.replace(/<!-- -->/g, "")).toContain("· 300 wordings");
  });
});
