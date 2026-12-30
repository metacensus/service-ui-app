import { describe, expect, it } from "vitest";

import type { FrameRead } from "../data/api-schema";
import {
  COLUMN_SHOWN,
  emptyViews,
  isMore,
  keptOf,
  layoutOf,
  lineId,
  mappingGraphOf,
  mappingOf,
  traceOf,
  type ColumnOrder,
  type GraphKind,
  type GraphNode,
  type MappingGraph,
  type MappingRun,
  type Slot,
} from "./schemaMapping";

const field = (name: string, over: { printedField?: string; mode?: string; type?: string; vocabulary?: string; computed?: { fromField: string; via: string } } = {}) => ({
  name,
  type: "string",
  description: "",
  mode: "free",
  required: false,
  vocabulary: "",
  printedField: "",
  missingReasons: [],
  ...over,
});
const frame = (entities: FrameRead["entities"]) => ({ entities }) as FrameRead;

const entities: FrameRead["entities"] = [
  {
    name: "sample",
    parent: "",
    key: ["id"],
    fields: [
      field("id"),
      field("label_printed", { mode: "stated" }),
      field("label", { printedField: "label_printed", mode: "read" }),
      field("label_stated", { printedField: "label_printed", mode: "stated" }),
      field("label_code", { printedField: "label_printed", mode: "read" }),
      field("note"),
      field("batch_printed", { mode: "stated" }),
      field("size", { printedField: "size_printed" }),
      field("caption", { mode: "stated" }),
      field("count", { mode: "stated", type: "number" }),
      field("unit", { mode: "stated", vocabulary: "units" }),
    ],
  },
  { name: "site", parent: "", key: ["id"], fields: [field("id"), field("note")] },
];

describe("mappingOf", () => {
  const mapping = mappingOf(frame(entities), "sample");

  it("lists each printed field with the fields that read it, in the entity's order", () => {
    expect(mapping.printed.map((p) => [p.key, p.kind, p.readers.map((r) => r.key)])).toEqual([
      ["label_printed", "wording", ["label", "label_stated", "label_code"]],
      ["size_printed", "wording", ["size"]],
    ]);
    expect(mapping.printed[0]!.readers.every((r) => r.kind === "field")).toBe(true);
  });

  it("lists fields with no printed field, leaving out printed and stated ones", () => {
    expect(mapping.unprinted.map((e) => e.key)).toEqual(["id", "note", "count", "unit"]);
  });

  it("lists stated string fields with no vocabulary that no field reads; a stated number or vocabulary field is a plain field", () => {
    expect(mapping.unread.map((e) => [e.key, e.kind])).toEqual([
      ["batch_printed", "wording"],
      ["caption", "wording"],
    ]);
  });

  it("names a field for a member, through runFieldNames", () => {
    expect(mapping.unprinted.map((e) => e.name)).toEqual(["id", "note", "count", "unit"]);
    expect(mapping.printed[0]!.name).toBe("label printed");
  });

  it("is empty for an entity the frame does not hold", () => {
    expect(mappingOf(frame(entities), "nowhere")).toEqual({ printed: [], unprinted: [], unread: [] });
  });
});

const text = (value: string) => ({ kind: "Text", text: value, number: "", flag: false, missing: "" });
const term = (vocabulary: string, id: string, printed: string) => ({ ...text(""), kind: "Term", term: { vocabulary, id, printed } });
const cell = (name: string, ...values: unknown[]) => ({ field: name, values, evidenceKeys: [], derivations: [] });
const row = (key: string, ...cells: unknown[]) => ({ entity: "sample", key, parentKey: "", cells });
const result = (paperId: string, ...rows: unknown[]) => ({ id: `r-${paperId}`, paperId, rows });

const graphEntities: FrameRead["entities"] = [
  {
    name: "sample",
    parent: "",
    key: ["id"],
    fields: [
      field("id"),
      field("label_printed", { mode: "stated" }),
      field("label", { printedField: "label_printed", mode: "read", vocabulary: "labels" }),
      field("label_alt", { printedField: "label_printed", mode: "read", vocabulary: "labels" }),
      field("size", { printedField: "size_printed", mode: "read", vocabulary: "sizes" }),
    ],
  },
];
const graphFrame = (results: unknown[]) => ({ entities: graphEntities, results }) as unknown as FrameRead;
const entry = (id: string, label: string, scope = "", excludes = "") => ({ id, label, scope, excludes });
const retired = (oldId: string, replacedBy: string) => ({ oldId, reason: "duplicate", replacedBy });
// "old" was retired in favour of "a"; "gone" was retired with no replacement.
const run = {
  vocabularies: [
    { name: "labels", entries: [entry("a", "Alpha", "Alpha grades of every kind.", "Beta grades."), entry("b", "Beta")], retired: [retired("old", "a"), retired("gone", "")] },
    { name: "sizes", entries: [], retired: [] },
  ],
} as unknown as MappingRun;

describe("mappingGraphOf", () => {
  const shown = new Set(["p1", "p2"]);
  const graph = mappingGraphOf(
    graphFrame([
      result(
        "p1",
        // Two fields read one wording in one row; one value is a retired id, one is a pending request.
        row("1", cell("label_printed", text("grade 3")), cell("label", term("labels", "a", "grade 3")), cell("label_alt", term("labels", "b", "grade 3"))),
        row("2", cell("label", term("labels", "old", "old alpha")), cell("size", term("sizes", "", "tiny"))),
        // No reader holds a term: the printed field's text is the wording.
        row("3", cell("label_printed", text("grade 4")), cell("label", { ...text(""), kind: "Missing", missing: "not_reported" }))
      ),
      result("p2", row("4", cell("label", term("labels", "a", "grade 3")))),
      result("p3", row("5", cell("label", term("labels", "b", "hidden paper"))))
    ]),
    "sample",
    shown,
    run
  );

  it("lists each wording, the fields that read a printed field and the values they read, most rows first, over the shown papers", () => {
    expect(graph.wordings.map((n) => [n.name, n.rows])).toEqual([["grade 3", 2], ["grade 4", 1], ["old alpha", 1], ["tiny", 1]]);
    expect(graph.fields.map((n) => [n.name, n.rows])).toEqual([["label", 4], ["label alt", 1], ["size", 1]]);
    expect(graph.values.map((n) => [n.name, n.rows, n.waiting])).toEqual([["Alpha", 3, false], ["Beta", 1, false], ["tiny", 1, true]]);
  });

  it("folds a retired id onto the entry that replaced it, by id", () => {
    expect(graph.values.find((n) => n.key === "v:labels:a")!.rows).toBe(3);
    expect(graph.links).toContainEqual({ from: "f:label", to: "v:labels:a", rows: 3 });
  });

  it("links a wording to each field that read it in a row, and says how many read it at once", () => {
    expect(graph.links).toContainEqual({ from: "w:grade 3", to: "f:label", rows: 2 });
    expect(graph.links).toContainEqual({ from: "w:grade 3", to: "f:label_alt", rows: 1 });
    expect(graph.wordings.find((n) => n.name === "grade 3")!.shared).toBe(2);
    expect(graph.wordings.find((n) => n.name === "grade 4")!.shared).toBe(1);
  });

  it("takes a wording from the printed field where the reader holds no term, and links no value", () => {
    expect(graph.links).toContainEqual({ from: "w:grade 4", to: "f:label", rows: 1 });
    expect(graph.links.some((l) => l.from === "f:label" && l.to.startsWith("v:") && l.rows === 0)).toBe(false);
  });

  it("is empty for papers it holds no result of, and keeps its readers as fields", () => {
    const none = mappingGraphOf(graphFrame([]), "sample", shown, run);
    expect([none.wordings, none.values, none.links]).toEqual([[], [], []]);
    expect(none.fields.map((n) => n.name)).toEqual(["label", "label alt", "size"]);
    expect(mappingGraphOf(graphFrame([]), "nowhere", shown, run).fields).toEqual([]);
  });

  it("traces a field both ways, a wording on to values, a value back to wordings, and a printed field's wordings", () => {
    const keys = (key: string) => [...traceOf(graph, key)!.nodes].sort();
    expect(keys("f:label_alt")).toEqual(["f:label_alt", "v:labels:b", "w:grade 3"]);
    expect(keys("w:grade 4")).toEqual(["f:label", "w:grade 4"]);
    expect(keys("v:labels:b")).toEqual(["f:label_alt", "v:labels:b", "w:grade 3"]);
    expect(keys("p:size_printed")).toEqual(["f:size", "v:sizes:?tiny", "w:tiny"]);
    expect(traceOf(graph, "f:id")).toBeUndefined();
    expect([...traceOf(graph, "f:label_alt")!.links].sort()).toEqual(["f:label_alt>v:labels:b", "w:grade 3>f:label_alt"]);
  });

  it("follows what was read: one field reading two wordings into different values lights only each wording's own value", () => {
    const g = mappingGraphOf(
      graphFrame([result("p1", row("1", cell("label_printed", text("M")), cell("label", term("labels", "a", "M"), term("labels", "b", "F"))), row("2", cell("label", term("labels", "b", "F"))))]),
      "sample",
      shown,
      run
    );
    const keys = (key: string) => [...traceOf(g, key)!.nodes].sort();
    expect(keys("w:M")).toEqual(["f:label", "v:labels:a", "w:M"]);
    expect(keys("w:F")).toEqual(["f:label", "v:labels:b", "w:F"]);
    expect(keys("v:labels:a")).toEqual(["f:label", "v:labels:a", "w:M"]);
    expect([...traceOf(g, "w:M")!.links].sort()).toEqual(["f:label>v:labels:a", "w:M>f:label"]);
    // The field holds both paths.
    expect(keys("f:label")).toEqual(["f:label", "v:labels:a", "v:labels:b", "w:F", "w:M"]);
  });

  it("holds a wording that has a '>' in it", () => {
    const g = mappingGraphOf(graphFrame([result("p1", row("1", cell("label_printed", text(">5 mm")), cell("label", term("labels", "a", ">5 mm"))))]), "sample", shown, run);
    expect(g.links).toContainEqual({ from: "w:>5 mm", to: "f:label", rows: 1 });
    expect(g.links).toContainEqual({ from: "f:label", to: "v:labels:a", rows: 1 });
    expect([...traceOf(g, "w:>5 mm")!.links].sort()).toEqual(["f:label>v:labels:a", "w:>5 mm>f:label"]);
  });

  it("keeps a retired id with no replacement as a box of its own, never folded onto another entry", () => {
    const g = mappingGraphOf(graphFrame([result("p1", row("1", cell("label", term("labels", "gone", "lost wording"))))]), "sample", shown, run);
    expect(g.values.map((n) => [n.key, n.name, n.scope, n.excludes])).toEqual([["v:labels:gone", "lost wording", "", ""]]);
  });

  it("reads a value as its entry's label, with the entry's scope and excludes", () => {
    const alpha = graph.values.find((n) => n.key === "v:labels:a")!;
    expect([alpha.name, alpha.scope, alpha.excludes]).toEqual(["Alpha", "Alpha grades of every kind.", "Beta grades."]);
    const beta = graph.values.find((n) => n.key === "v:labels:b")!;
    expect([beta.name, beta.scope, beta.excludes]).toEqual(["Beta", "", ""]);
  });

  it("folds a retired id onto its replacement's box, name, scope and excludes", () => {
    const g = mappingGraphOf(graphFrame([result("p1", row("1", cell("label", term("labels", "old", "old alpha"))))]), "sample", shown, run);
    expect(g.values.map((n) => [n.key, n.name, n.scope, n.excludes])).toEqual([["v:labels:a", "Alpha", "Alpha grades of every kind.", "Beta grades."]]);
  });

  it("keeps an unknown id as a box of its own, named by its printed text, else never by its id", () => {
    const g = mappingGraphOf(
      graphFrame([result("p1", row("1", cell("label", term("labels", "zzz", "odd wording"))), row("2", cell("label", term("labels", "qqq", ""))))]),
      "sample",
      shown,
      run
    );
    expect(g.values.map((n) => [n.key, n.scope, n.excludes]).sort()).toEqual([
      ["v:labels:qqq", "", ""],
      ["v:labels:zzz", "", ""],
    ]);
    expect(g.values.find((n) => n.key === "v:labels:zzz")!.name).toBe("odd wording");
    expect(g.values.find((n) => n.key === "v:labels:qqq")!.name).not.toContain("qqq");
  });

  it("waits a pending request, keyed by its printed text", () => {
    const tiny = graph.values.find((n) => n.waiting)!;
    expect([tiny.key, tiny.name, tiny.scope, tiny.excludes]).toEqual(["v:sizes:?tiny", "tiny", "", ""]);
  });

  it("keeps each term's own id's box, named by its printed text, where the vocabularies were not read", () => {
    const g = mappingGraphOf(graphFrame([result("p1", row("1", cell("label", term("labels", "old", "old alpha"))), row("2", cell("label", term("labels", "a", "grade 3"))))]), "sample", shown, {});
    expect(g.values.map((n) => [n.key, n.name, n.scope]).sort()).toEqual([
      ["v:labels:a", "grade 3", ""],
      ["v:labels:old", "old alpha", ""],
    ]);
  });

  it("holds hundreds of wordings, each counted, for a column to cut", () => {
    const rows = Array.from({ length: 300 }, (_, i) => row(`n${i}`, cell("label_printed", text(`wording ${i}`)), cell("label")));
    const big = mappingGraphOf(graphFrame([result("p1", ...rows)]), "sample", shown, run);
    expect(big.wordings).toHaveLength(300);
    expect(big.wordings.length).toBeGreaterThan(COLUMN_SHOWN);
  });
});

describe("the bands", () => {
  const banded: FrameRead["entities"] = [
    {
      name: "cohort",
      parent: "",
      key: ["id"],
      fields: [
        field("id", { mode: "stated" }),
        field("label_printed", { mode: "stated" }),
        field("label", { printedField: "label_printed", mode: "read", vocabulary: "labels" }),
        field("note"),
        field("n_total", { mode: "stated", type: "number" }),
        field("family", { mode: "read", computed: { fromField: "label", via: "family" } }),
        field("n_events", { mode: "computed", type: "number" }),
      ],
    },
  ];
  const cohortRow = (key: string, ...cells: unknown[]) => ({ entity: "cohort", key, parentKey: "", cells });
  const missing = { ...text(""), kind: "Missing", missing: "not_reported" };
  const g = mappingGraphOf(
    { entities: banded, results: [
      result("p1", cohortRow("1", cell("id", text("A")), cell("n_total", text("40"))), cohortRow("2", cell("id", text("B")), cell("n_total", missing))),
      result("p3", cohortRow("3", cell("id", text("C")), cell("n_total", text("12")))),
    ] } as unknown as FrameRead,
    "cohort",
    new Set(["p1", "p2"]),
    run
  );
  const keyed = (bands: MappingGraph["bands"]) => bands.map((band) => [band.node.key, band.mode, band.rule, band.node.rows]);

  it("bands each stated or computed field that names no printed field and is named by none, most rows first, then in the entity's order", () => {
    expect(keyed(g.bands)).toEqual([
      ["f:id", "stated", "", 2],
      ["f:n_total", "stated", "", 1],
      ["f:family", "computed", "family of label", 0],
      ["f:n_events", "computed", "", 0],
    ]);
    // A printed field heads its wordings, a reader reads, and a free field is neither.
    expect(g.fields.map((n) => n.key)).toEqual(["f:label"]);
    expect(g.bands.every((band) => band.node.kind === "field")).toBe(true);
  });

  it("traces a band to its field alone, by its key or the list's printed key", () => {
    expect([...traceOf(g, "f:n_total")!.nodes]).toEqual(["f:n_total"]);
    expect([...traceOf(g, "p:id")!.links]).toEqual([]);
    expect([...traceOf(g, "p:id")!.nodes]).toEqual(["f:id"]);
  });

  it("keeps the bands a Field search matches, none under another column's, and counts them in the Field column", () => {
    const views = search({ field: "n " });
    views.field.empty = true;
    expect(layoutOf(g, emptyViews()).kept.field).toBe(5);
    expect(layoutOf(g, views).bands.map((band) => band.node.key)).toEqual(["f:n_total", "f:n_events"]);
    expect(layoutOf(g, views).kept.field).toBe(2);
    expect(layoutOf(g, search({ wording: "a" })).bands).toEqual([]);
    expect(layoutOf(g, search({ wording: "a" })).kept.field).toBe(0);
  });

  it("holds a band with no rows behind the Field column's foot with the fields' own, and draws it once the foot is open", () => {
    const shut = layoutOf(g, emptyViews());
    expect(shut.bands.map((band) => band.node.key)).toEqual(["f:id", "f:n_total"]);
    expect(shut.slots.field.map((slot) => ("node" in slot ? slot.node.key : slot.keys))).toEqual([["f:label", "f:family", "f:n_events"]]);
    const open = emptyViews();
    open.field.empty = true;
    expect(layoutOf(g, open).bands.map((band) => band.node.key)).toEqual(["f:id", "f:n_total", "f:family", "f:n_events"]);
  });

  it("orders the bands by the Field column's order", () => {
    const views = ordered("field", "fewest");
    views.field.empty = true;
    expect(layoutOf(g, views).bands.map((band) => band.node.key)).toEqual(["f:n_total", "f:id", "f:family", "f:n_events"]);
  });

  it("holds the bands past the first COLUMN_SHOWN of the Field column's items behind +n more", () => {
    const band = (name: string, rows: number) => ({ node: { ...g.bands[0]!.node, key: `f:${name}`, name, rows }, mode: "stated" as const, rule: "" });
    const many = { ...g, fields: [], bands: Array.from({ length: COLUMN_SHOWN + 3 }, (_, i) => band(`b${i}`, 20 - i)) };
    const shut = layoutOf(many, emptyViews());
    expect(shut.bands).toHaveLength(COLUMN_SHOWN);
    expect(shut.slots.field.map((slot) => ("node" in slot ? slot.node.key : slot.keys.length))).toEqual([3]);
    const open = emptyViews();
    open.field.open = true;
    expect(layoutOf(many, open).bands).toHaveLength(COLUMN_SHOWN + 3);
  });
});

const search = (over: Partial<Record<GraphKind, string>>) => {
  const views = emptyViews();
  for (const kind of Object.keys(over) as GraphKind[]) views[kind].query = over[kind]!;
  return views;
};
const ordered = (kind: GraphKind, order: ColumnOrder) => {
  const views = emptyViews();
  views[kind].order = order;
  return views;
};

describe("keptOf and layoutOf", () => {
  const box = (kind: GraphKind, name: string, rows = 1): GraphNode => ({ key: `${kind[0]}:${name}`, kind, name, rows, waiting: false, shared: 1, printed: [], scope: "", excludes: "" });
  const names = (slots: Slot[]) => slots.map((slot) => ("node" in slot ? slot.node.name : slot.toggle));
  const lineIds = (lines: ReturnType<typeof layoutOf>["lines"]) => lines.map(lineId).sort();

  describe("a small graph", () => {
    // "grade 3" is read by two fields, "grade 4" and "grade 5" by one each; "tiny" is read by `size` with no value; `idle` is read in no row.
    const reads: MappingGraph["reads"] = [
      { wording: "w:grade 3", field: "f:label", value: "v:Alpha" },
      { wording: "w:grade 3", field: "f:label_alt", value: "v:Beta" },
      { wording: "w:grade 4", field: "f:label", value: "v:Alpha" },
      { wording: "w:grade 5", field: "f:label_alt", value: "v:Beta" },
      { wording: "w:tiny", field: "f:size" },
    ];
    const graph: MappingGraph = {
      wordings: [box("wording", "grade 3", 4), box("wording", "grade 4", 3), box("wording", "grade 5", 2), box("wording", "tiny", 2)],
      fields: [box("field", "label", 5), box("field", "label_alt", 3), box("field", "size", 2), box("field", "idle", 0)],
      values: [box("value", "Alpha", 5), box("value", "Beta", 3)],
      links: [
        { from: "w:grade 3", to: "f:label", rows: 3 },
        { from: "w:grade 3", to: "f:label_alt", rows: 1 },
        { from: "w:grade 4", to: "f:label", rows: 3 },
        { from: "w:grade 5", to: "f:label_alt", rows: 2 },
        { from: "w:tiny", to: "f:size", rows: 2 },
        { from: "f:label", to: "v:Alpha", rows: 5 },
        { from: "f:label_alt", to: "v:Beta", rows: 3 },
      ],
      reads,
      bands: [],
    };
    const nodes = (kept: ReturnType<typeof keptOf>) => [...kept!.nodes].sort();

    it("keeps nothing back where no column holds a query, whitespace alone being none", () => {
      expect(keptOf(graph, emptyViews())).toBeUndefined();
      expect(keptOf(graph, search({ wording: "  " }))).toBeUndefined();
    });

    it("keeps a Printed match with the fields and values on its readings, and the lines between them", () => {
      const kept = keptOf(graph, search({ wording: "GRADE 3" }));
      expect(nodes(kept)).toEqual(["f:label", "f:label_alt", "v:Alpha", "v:Beta", "w:grade 3"]);
      expect([...kept!.links].sort()).toEqual(["f:label>v:Alpha", "f:label_alt>v:Beta", "w:grade 3>f:label", "w:grade 3>f:label_alt"]);
    });

    it("keeps only the values a kept field read from the kept wording", () => {
      const kept = keptOf(graph, search({ wording: "grade 5" }));
      expect(nodes(kept)).toEqual(["f:label_alt", "v:Beta", "w:grade 5"]);
      expect(kept!.links.has("w:grade 3>f:label_alt")).toBe(false);
    });

    it("keeps both sides of a Field match, and a wording read with no value in a Value search fails it", () => {
      expect(nodes(keptOf(graph, search({ field: "alt" })))).toEqual(["f:label_alt", "v:Beta", "w:grade 3", "w:grade 5"]);
      expect(nodes(keptOf(graph, search({ value: "a" })))).not.toContain("w:tiny");
    });

    it("keeps a match with no rows where only its column is searched", () => {
      expect(nodes(keptOf(graph, search({ field: "idle" })))).toEqual(["f:idle"]);
      expect(nodes(keptOf(graph, search({ field: "idle", wording: "grade" })))).toEqual([]);
    });

    it("keeps only the readings matching every search, dropping a match that connects to no match of the other", () => {
      const kept = keptOf(graph, search({ wording: "grade 3", value: "alpha" }));
      expect(nodes(kept)).toEqual(["f:label", "v:Alpha", "w:grade 3"]);
      expect([...kept!.links].sort()).toEqual(["f:label>v:Alpha", "w:grade 3>f:label"]);
      expect(nodes(keptOf(graph, search({ wording: "grade 5", value: "alpha" })))).toEqual([]);
    });

    it("slots only kept boxes and counts each column, with the lines between them", () => {
      const { slots, lines, kept } = layoutOf(graph, search({ wording: "grade 3" }));
      expect(names(slots.wording)).toEqual(["grade 3"]);
      expect(names(slots.field)).toEqual(["label", "label_alt"]);
      expect(names(slots.value)).toEqual(["Alpha", "Beta"]);
      expect(kept).toEqual({ wording: 1, field: 2, value: 2 });
      expect(lineIds(lines)).toEqual(["f:label>v:Alpha", "f:label_alt>v:Beta", "w:grade 3>f:label", "w:grade 3>f:label_alt"]);
      // With no search, each column counts all it holds, the foot's items too.
      expect(layoutOf(graph, emptyViews()).kept).toEqual({ wording: 4, field: 4, value: 2 });
    });

    it("sorts a column by fewest rows, a tie keeping its order under most rows", () => {
      expect(names(layoutOf(graph, ordered("field", "fewest")).slots.field)).toEqual(["size", "label_alt", "label", "empty"]);
      expect(names(layoutOf(graph, ordered("wording", "fewest")).slots.wording)).toEqual(["grade 5", "tiny", "grade 4", "grade 3"]);
    });

    it("puts a wording read by two fields under the one with more rows of it, and under the higher field on a tie", () => {
      const fields = names(layoutOf(graph, ordered("wording", "fields")).slots.wording);
      // `label` first: grade 3 shares 3 rows with it and 1 with `label_alt`; grade 4 follows it by its line's rows.
      expect(fields).toEqual(["grade 3", "grade 4", "grade 5", "tiny"]);
      const tie: MappingGraph = { ...graph, links: graph.links.map((link) => (link.from === "w:grade 3" && link.to === "f:label_alt" ? { ...link, rows: 3 } : link)) };
      expect(names(layoutOf(tie, ordered("wording", "fields")).slots.wording)[0]).toBe("grade 3");
    });

    it("runs items under one field by that line's rows, and follows the Field column under fewest rows", () => {
      // Under `label`: grade 3 and grade 4 tie at 3 rows, so their own order holds.
      const reverse: MappingGraph = { ...graph, wordings: [...graph.wordings].reverse() };
      expect(names(layoutOf(reverse, ordered("wording", "fields")).slots.wording)).toEqual(["grade 4", "grade 3", "grade 5", "tiny"]);
      const views = ordered("wording", "fields");
      views.field.order = "fewest";
      // Fields now run size, label_alt, label: tiny first, then grade 5 under label_alt, then label's two.
      expect(names(layoutOf(graph, views).slots.wording)).toEqual(["tiny", "grade 5", "grade 3", "grade 4"]);
    });

    it("puts a value under its field the same way, and an item with no line last", () => {
      const more: MappingGraph = { ...graph, values: [...graph.values, box("value", "Zeta", 1)] };
      const views = ordered("value", "fields");
      views.field.order = "fewest";
      expect(names(layoutOf(more, views).slots.value)).toEqual(["Beta", "Alpha", "Zeta"]);
    });
  });

  describe("a graph with a column past the twelfth", () => {
    const wordings = Array.from({ length: 20 }, (_, i) => box("wording", `w${i}`, 100 - i));
    const graph: MappingGraph = {
      wordings,
      fields: [box("field", "label", 50), box("field", "other", 5), box("field", "idle", 0)],
      values: [box("value", "Alpha", 50)],
      links: [...wordings.map((w) => ({ from: w.key, to: "f:label", rows: 2 })), { from: "w:w0", to: "f:other", rows: 1 }, { from: "f:label", to: "v:Alpha", rows: 40 }],
      reads: [...wordings.map((w) => ({ wording: w.key, field: "f:label", value: "v:Alpha" })), { wording: "w:w0", field: "f:other" }],
      bands: [],
    };
    const closed = emptyViews();

    it("slots the top 12, then +n more, then the foot; the rest and the unrowed items come in once opened", () => {
      const { slots } = layoutOf(graph, closed);
      expect(names(slots.wording)).toEqual([...wordings.slice(0, COLUMN_SHOWN).map((w) => w.name), "more"]);
      expect(names(slots.field)).toEqual(["label", "other", "empty"]);
      const more = slots.wording[COLUMN_SHOWN]!;
      expect("toggle" in more && more.keys).toEqual(wordings.slice(COLUMN_SHOWN).map((w) => w.key));

      const views = emptyViews();
      views.wording.open = true;
      views.field.empty = true;
      const open = layoutOf(graph, views).slots;
      expect(names(open.wording)).toEqual([...wordings.slice(0, COLUMN_SHOWN).map((w) => w.name), "more", ...wordings.slice(COLUMN_SHOWN).map((w) => w.name)]);
      expect(names(open.field)).toEqual(["label", "other", "empty", "idle"]);
    });

    it("has no foot where every item has rows", () => {
      expect(names(layoutOf({ ...graph, fields: graph.fields.slice(0, 2) }, closed).slots.field)).toEqual(["label", "other"]);
    });

    it("merges the links to hidden items into one line from the toggle, with the links and the items it stands for", () => {
      const { lines } = layoutOf(graph, closed);
      const merged = lines.find((line) => lineId(line) === "more:wording>f:label")!;
      expect(merged.from).toEqual({ kind: "wording", slot: COLUMN_SHOWN });
      expect(isMore(merged.ends[0])).toBe(true);
      expect(merged.links).toEqual(wordings.slice(COLUMN_SHOWN).map((w) => `${w.key}>f:label`));
      expect(merged.hidden).toBe(8);
      expect(merged.rows).toBe(16);
      expect(lines.filter((line) => line.from.kind === "wording" && line.ends[1] === "f:label")).toHaveLength(COLUMN_SHOWN + 1);
      // A line from a shown item holds its own link, and the field to its value is untouched.
      expect(lines.find((line) => lineId(line) === "w:w0>f:other")!.hidden).toBe(0);
      expect(lines.find((line) => lineId(line) === "f:label>v:Alpha")!.links).toEqual(["f:label>v:Alpha"]);
    });

    it("draws each hidden item's own line once the toggle is open", () => {
      const views = emptyViews();
      views.wording.open = true;
      const { lines, slots } = layoutOf(graph, views);
      expect(lines.filter((line) => line.ends[1] === "f:label" && line.from.kind === "wording")).toHaveLength(20);
      expect(lines.find((line) => lineId(line) === "w:w19>f:label")!.from.slot).toBe(names(slots.wording).indexOf("w19"));
    });

    it("joins two toggles with one line where both ends are hidden", () => {
      const fields = Array.from({ length: 14 }, (_, i) => box("field", `f${i}`, 14 - i));
      const both: MappingGraph = {
        ...graph,
        fields,
        links: [{ from: "w:w15", to: "f:f13", rows: 1 }, { from: "w:w16", to: "f:f12", rows: 1 }],
        reads: [{ wording: "w:w15", field: "f:f13" }, { wording: "w:w16", field: "f:f12" }],
      };
      const { lines } = layoutOf(both, closed);
      expect(lines).toHaveLength(1);
      expect(lineId(lines[0]!)).toBe("more:wording>more:field");
      expect(lines[0]).toMatchObject({ hidden: 4, rows: 2 });
    });

    it("holds only the survivors of a search behind +n more, and drops the line to a hidden end", () => {
      const { slots, lines, kept } = layoutOf(graph, search({ wording: "w1" }));
      // "w1" and "w10" to "w19".
      expect(kept.wording).toBe(11);
      // Eleven survivors fit under the twelfth: no "+n more".
      expect(names(slots.wording)).toEqual(["w1", "w10", "w11", "w12", "w13", "w14", "w15", "w16", "w17", "w18", "w19"]);
      expect(lines.find((line) => lineId(line) === "w:w0>f:other")).toBeUndefined();
      expect(lines.find((line) => lineId(line) === "w:w1>f:label")).toBeDefined();
      // Of the fields, only the one the survivors were read by, and no foot.
      expect(names(slots.field)).toEqual(["label"]);

    });
  });
});
