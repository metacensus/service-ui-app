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
    expect(html).toContain('aria-label="label read “grade 3” in 3 rows"');
    expect(html).toContain('aria-label="label became Alpha in 4 rows"');
  });

  it("names each gap a group of lines, each line an image named by its words, one tab stop per gap, and no title", () => {
    const html = render(null, null);
    for (const label of ["Lines from each wording to the field that read it", "Lines from each field to the value it became"])
      expect(html).toMatch(new RegExp(`<svg aria-label="${label}"[^>]*role="group"`));
    expect(html).not.toContain('role="img" viewBox');
    expect(html).not.toContain("<title>");
    const targets = [...html.matchAll(/<path[^>]*data-line-target="[^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(targets).toHaveLength(graph.links.length);
    expect(targets.every((target) => target.includes('role="img"'))).toBe(true);
    expect(targets.filter((target) => target.includes('tabindex="0"'))).toHaveLength(2);
  });

  it("says the selection's path in words, a wording's readings first, each most rows first, and leaves it be under a point", () => {
    const status = (html: string) => html.match(/<p[^>]*role="status"[^>]*>(.*?)<\/p>/)![1]!.replace(/<!-- -->/g, "");
    expect(status(render(null, null))).toBe("Select a box to read its path in words.");
    expect(status(render("f:label", null))).toBe(
      "Path · 3 readings: label read “grade 3” in 3 rows; label read “grade 4” in 1 row; label became Alpha in 4 rows"
    );
    expect(status(render("v:tiny", "f:label"))).toBe("Path · 2 readings: label_alt read “grade 3” in 1 row; label_alt became tiny in 1 row");
    // A point alone says nothing.
    expect(status(render(null, "v:tiny"))).toBe("Select a box to read its path in words.");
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

  it("says a line into held-back fields with the field end counted, one or many", () => {
    const many = (n: number) => {
      const fields = Array.from({ length: 12 + n }, (_, i) => node("field", `field ${i}`, { rows: 100 - i }));
      const links = fields.flatMap((f) => [{ from: "w:grade 3", to: f.key, rows: 1 }, { from: f.key, to: "v:Alpha", rows: 1 }]);
      return render(null, null, { ...graph, fields, links });
    };
    expect(many(1)).toContain('aria-label="1 more field read “grade 3”"');
    expect(many(1)).toContain('aria-label="1 more field became Alpha"');
    expect(many(4)).toContain('aria-label="4 more fields read “grade 3”"');
    expect(many(4)).toContain('aria-label="4 more fields became Alpha"');
  });

  it("names a path's first five readings, then counts the rest", () => {
    const wordings = Array.from({ length: 7 }, (_, i) => node("wording", `wording ${i}`, { rows: 10 - i }));
    const links = [...wordings.map((w, i) => ({ from: w.key, to: "f:label", rows: 10 - i })), { from: "f:label", to: "v:Alpha", rows: 4 }];
    const reads = wordings.map((w) => ({ wording: w.key, field: "f:label", value: "v:Alpha" }));
    const html = render("f:label", null, { ...graph, wordings, links, reads });
    const status = html.match(/<p[^>]*role="status"[^>]*>(.*?)<\/p>/)![1]!.replace(/<!-- -->/g, "");
    expect(status).toBe(
      "Path · 8 readings: label read “wording 0” in 10 rows; label read “wording 1” in 9 rows; label read “wording 2” in 8 rows; label read “wording 3” in 7 rows; label read “wording 4” in 6 rows; and 3 more readings"
    );
  });

  it("shows a column's top 12 with +n more as a button, for 300 wordings", () => {
    const wordings = Array.from({ length: 300 }, (_, i) => node("wording", `wording ${i}`, { rows: 300 - i }));
    const links = wordings.map((w) => ({ from: w.key, to: "f:label", rows: 1 }));
    const html = render(null, null, { ...graph, wordings, links });
    expect(html.match(/data-node="w:/g)).toHaveLength(12);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*data-more="wording"[^>]*>\+288 more wordings<\/button>/);
    expect(html).toContain('data-link="more:wording&gt;f:label"');
    expect(html).toContain('aria-label="label read 288 more wordings"');
    expect(html).toContain('aria-label="Search wordings"');
    expect(html.replace(/<!-- -->/g, "")).toContain("· 300 wordings");
  });

  it("foots a column with its items that have no rows", () => {
    const html = render(null, null, { ...graph, fields: [...graph.fields, node("field", "idle", { rows: 0 })] });
    expect(html).toMatch(/data-empty="field"[^>]*>\+1 field with no rows</);
    expect(html).not.toContain('data-node="f:idle"');
  });
});
