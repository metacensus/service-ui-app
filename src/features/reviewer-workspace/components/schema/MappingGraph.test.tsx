import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { GraphBand, GraphKind, GraphNode, MappingGraph as Graph } from "../../model/schemaMapping";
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
  bands: [],
};
const copied = (name: string, rows = 2): GraphBand => ({ node: node("field", name, { rows }), mode: "stated", rule: "" });
const made = (name: string, rule: string): GraphBand => ({ node: node("field", name), mode: "computed", rule });
const render = (selected: string | null, pointed: string | null, g = graph) =>
  renderToString(<MappingGraph graph={g} pointed={pointed} selected={selected} onPoint={() => {}} onSelect={() => {}} />);
const stateOf = (html: string, key: string) => html.match(new RegExp(`data-node="${key}"[^>]*data-state="(\\w+)"`))?.[1] ?? html.match(new RegExp(`data-state="(\\w+)"[^>]*data-node="${key}"`))?.[1];

describe("MappingGraph", () => {
  it("titles each column in more than one word, with a count and its unit, and no caption in any title", () => {
    const html = render(null, null);
    const titles = [...html.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map((m) => m[1]!.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    expect(titles).toEqual(["Printed wording · 2 wordings", "Schema field · 2 fields", "Value read · 2 values"]);
    for (const title of titles) expect(title.split(" · ")[0]!.split(" ").length).toBeGreaterThan(1);
    // The caption is a connector in each gap, apart from the titles, and each line says what it joins.
    const captions = [...html.matchAll(/<span[^>]*data-caption=""[^>]*>(.*?)<\/span><svg/g)];
    expect(captions).toHaveLength(2);
    expect(captions.every((m) => m[1]!.includes("read from"))).toBe(true);
    expect(titles.join(" ")).not.toContain("read from");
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

  it("heads every column the same: the kind's icon and title as one button in its heading, then its search and its order on one line", () => {
    const html = render(null, null);
    for (const [kind, name, unit] of [["wording", "Printed wording", "wordings"], ["field", "Schema field", "fields"], ["value", "Value read", "values"]] as const) {
      const head = html.match(new RegExp(`data-head="${kind}".*?(?=data-head=|data-column=|data-caption=)`))![0];
      expect(head).toMatch(new RegExp(`<h3[^>]*><button[^>]*data-head-name="${kind}"[^>]*><svg[^>]*aria-hidden="true"[^>]*>.*?</svg>${name}</button>`));
      // Every explanation opens on a plain hover: the head asks for no help cursor.
      expect(head).not.toContain("cursor-help");
      const controls = head.slice(head.indexOf("data-head-controls"));
      expect(controls).toContain(`aria-label="Search ${unit}"`);
      expect(controls.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain(`Order ${unit}: Most rows`);
    }
  });

  it("draws a copied field as one straight band through its field's box, marked =, with no Printed or Value box, below the read fields", () => {
    const html = render(null, null, { ...graph, bands: [copied("n_total")] });
    const band = html.slice(html.indexOf('data-band="f:n_total"'), html.indexOf('data-testid="mapping-path"'));
    expect(html.indexOf('data-band="f:n_total"')).toBeGreaterThan(html.lastIndexOf("data-column="));
    expect(band).toContain('data-band-mode="stated"');
    expect(band).toMatch(/class="[^"]*col-\[1\/-1\][^"]*" data-band-line=""/);
    expect(band).not.toContain("<path");
    expect(band.match(/data-node="/g)).toHaveLength(1);
    expect(band).toContain('data-node="f:n_total"');
    const mark = band.match(/<span[^>]*data-copied=""[^>]*>(.*?)<\/span>/)!;
    expect(mark[1]).toBe("=");
    expect(mark[0]).toMatch(/aria-label="Copied as printed[^"]*"/);
    expect(band).not.toContain("data-rule");
    expect(html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain("Schema field · 3 fields");
  });

  it("draws a computed field's band from its rule, at Printed's inner edge, with no =", () => {
    const band = render(null, null, { ...graph, bands: [made("family", "family of label")] });
    expect(band).toContain('data-band-mode="computed"');
    expect(band).toMatch(/class="[^"]*col-\[2\/-1\][^"]*" data-band-line=""/);
    const rule = band.match(/<span[^>]*data-rule=""[^>]*>(.*?)<\/span>/)!;
    expect(rule[1]!.replace(/<!-- -->/g, "")).toBe("ƒ family of label");
    expect(rule[0]).toContain('aria-label="Made by a rule: family of label"');
    expect(band).not.toContain("data-copied");
  });

  it("curves every read line", () => {
    const html = render(null, null, { ...graph, bands: [copied("n_total")] });
    const ds = [...html.matchAll(/<path[^>]*d="([^"]*)"[^>]*data-link=/g)].map((m) => m[1]!);
    expect(ds).toHaveLength(graph.links.length);
    expect(ds.every((d) => / C/.test(d))).toBe(true);
  });

  it("draws a table of bands alone with no line and no empty slot", () => {
    const html = render(null, null, { wordings: [], fields: [], values: [], links: [], reads: [], bands: [copied("id"), copied("n_total", 1)] });
    expect(html).not.toContain("data-link=");
    expect(html.match(/data-band="/g)).toHaveLength(2);
    expect(html).toMatch(/data-column="wording" style="height:0(px)?"/);
  });

  it("selects a band from its box or the list's printed key, says it in words and dims the rest", () => {
    const g = { ...graph, bands: [copied("n_total")] };
    const status = (html: string) => html.match(/<p[^>]*role="status"[^>]*>(.*?)<\/p>/)![1]!.replace(/<!-- -->/g, "");
    for (const key of ["f:n_total", "p:n_total"]) {
      const html = render(key, null, g);
      expect(stateOf(html, "f:n_total")).toBe("selected");
      expect(stateOf(html, "f:label")).toBe("dim");
      expect(status(html)).toBe("Path · n_total copied as printed in 2 rows");
    }
    expect(status(render("f:family", null, { ...graph, bands: [made("family", "family of label")] }))).toBe("Path · family made by a rule, family of label, in 1 row");
  });

  it("quotes a wording, draws no diamond, and draws a waiting value's hourglass inside its button, hidden, for its preview to name", () => {
    const html = render(null, null);
    expect(html).toContain("“grade 3”");
    expect(html).not.toContain("◆");
    expect(html).toContain("4 rows · 2 fields at once");
    expect(html).toMatch(/<button[^>]*data-node="v:tiny"[^>]*><svg[^>]*data-waiting=""[^>]*aria-hidden="true"/);
    expect(html).not.toMatch(/aria-describedby="[^"]/);
  });

  it("draws no `title` on a box: every box previews", () => {
    expect(render(null, null)).not.toMatch(/ title="/);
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

  it("foots a band with no rows behind the Field column's foot", () => {
    const html = render(null, null, { ...graph, bands: [copied("n_total"), copied("n_events", 0)] });
    expect(html).toMatch(/data-empty="field"[^>]*>\+1 field with no rows</);
    expect(html.match(/data-band="/g)).toHaveLength(1);
    expect(html).not.toContain('data-band="f:n_events"');
  });

  it("holds bands past the first 12 behind +n more", () => {
    const bands = Array.from({ length: 15 }, (_, i) => copied(`b${i}`, 20 - i));
    const html = render(null, null, { wordings: [], fields: [], values: [], links: [], reads: [], bands });
    expect(html.match(/data-band="/g)).toHaveLength(12);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*data-more="field"[^>]*>\+3 more fields<\/button>/);
  });

  it("foots a column with its items that have no rows", () => {
    const html = render(null, null, { ...graph, fields: [...graph.fields, node("field", "idle", { rows: 0 })] });
    expect(html).toMatch(/data-empty="field"[^>]*>\+1 field with no rows</);
    expect(html).not.toContain('data-node="f:idle"');
  });
});
