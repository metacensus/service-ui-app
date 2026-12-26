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
  scope: "",
  excludes: "",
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

  it("heads every column the same: the kind's icon and name as one button in its heading, a search, and an order reading Most rows", () => {
    const html = render(null, null);
    for (const [kind, name, unit] of [["wording", "Printed", "wordings"], ["field", "Field", "fields"], ["value", "Value", "values"]] as const) {
      const head = html.match(new RegExp(`data-head="${kind}".*?(?=data-head=|data-column=)`))![0];
      expect(head).toMatch(new RegExp(`<h3[^>]*><button[^>]*data-head-name="${kind}"[^>]*><svg[^>]*aria-hidden="true"[^>]*>.*?</svg>${name}</button>`));
      expect(head).toContain(`aria-label="Search ${unit}"`);
      expect(head.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain(`Order ${unit}: Most rows`);
    }
  });

  it("quotes a wording, draws no diamond, and names the hourglass beside a waiting value's button", () => {
    const html = render(null, null);
    expect(html).toContain("“grade 3”");
    expect(html).not.toContain("◆");
    expect(html).toContain("4 rows · 2 fields at once");
    const id = html.match(/<svg[^>]*id="([^"]+)"[^>]*aria-label="waiting for a value"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`aria-describedby="${id}"`);
  });

  it("titles a box with no preview, and leaves the title to the preview of a value that waits or has a scope", () => {
    const scoped = { ...graph, values: [...graph.values, node("value", "Gamma", { scope: "Gamma and its kin." })] };
    const html = render(null, null, scoped);
    expect(html).toContain('title="Alpha"');
    expect(html).toContain('title="label"');
    expect(html).not.toContain('title="tiny"');
    expect(html).not.toContain('title="Gamma"');
  });

  it("gives each kind its tint pair, and a selected box an inset ring", () => {
    const html = render(null, null);
    const boxOf = (key: string) => html.match(new RegExp(`class="([^"]*)" data-box="${key}"`))![1]!;
    expect(boxOf("w:grade 3")).toContain("border-mc-tint-blue-ink bg-mc-tint-blue-fill text-mc-tint-blue-ink");
    expect(boxOf("f:label")).toContain("border-mc-tint-grey-ink bg-mc-tint-grey-fill text-mc-tint-grey-ink");
    expect(boxOf("v:Alpha")).toContain("border-mc-tint-purple-ink bg-mc-tint-purple-fill text-mc-tint-purple-ink");
    const picked = render("f:label_alt", null);
    const pickedBox = (key: string) => picked.match(new RegExp(`class="([^"]*)" data-box="${key}"`))![1]!;
    expect(pickedBox("f:label_alt")).toContain("ring-2 ring-inset ring-mc-ink-accent");
    expect(pickedBox("f:label")).not.toContain("ring-2");
    // A box off the path fades its fill and border and keeps its ink.
    expect(pickedBox("v:Alpha")).toContain("border-current/25 bg-transparent");
    expect(pickedBox("v:Alpha")).toContain("text-mc-tint-purple-ink");
    expect(pickedBox("v:Alpha")).not.toContain("opacity-40");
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
    // A pointed box takes the gold.
    expect(html.match(/class="([^"]*)" data-box="w:grade 4"/)![1]).toContain("border-mc-tint-gold-ink bg-mc-tint-gold-fill text-mc-tint-gold-ink");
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

  it("shows a column's top 12 with +n more as a button, for 300 wordings", () => {
    const wordings = Array.from({ length: 300 }, (_, i) => node("wording", `wording ${i}`, { rows: 300 - i }));
    const links = wordings.map((w) => ({ from: w.key, to: "f:label", rows: 1 }));
    const html = render(null, null, { ...graph, wordings, links });
    expect(html.match(/data-node="w:/g)).toHaveLength(12);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*data-more="wording"[^>]*>\+288 more wordings<\/button>/);
    expect(html).toContain('data-link="more:wording&gt;f:label"');
    expect(html).toContain("label read from 288 more wordings");
    expect(html).toContain('aria-label="Search wordings"');
    expect(html.replace(/<!-- -->/g, "")).toContain("· 300 wordings");
  });

  it("foots a column with its items that have no rows", () => {
    const html = render(null, null, { ...graph, fields: [...graph.fields, node("field", "idle", { rows: 0 })] });
    expect(html).toMatch(/data-empty="field"[^>]*>\+1 field with no rows</);
    expect(html).not.toContain('data-node="f:idle"');
  });
});
