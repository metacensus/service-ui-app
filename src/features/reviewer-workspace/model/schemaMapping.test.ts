import { describe, expect, it } from "vitest";

import type { FrameRead } from "../data/api-schema";
import { COLUMN_SHOWN, mappingGraphOf, mappingOf, traceOf } from "./schemaMapping";

const field = (name: string, over: { printedField?: string; mode?: string; type?: string; vocabulary?: string } = {}) => ({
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

  it("names a field qualified by its entity where two entities share the name", () => {
    expect(mapping.unprinted.map((e) => e.name)).toEqual(["sample.id", "sample.note", "count", "unit"]);
    expect(mapping.printed[0]!.name).toBe("label_printed");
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
const graphFrame = (results: unknown[]) =>
  ({
    entities: graphEntities,
    groups: [
      {
        name: "sample",
        labels: [
          { vocabulary: "labels", id: "a", label: "Alpha", aliases: [], fields: ["label"] },
          { vocabulary: "labels", id: "b", label: "Beta", aliases: [], fields: ["label"] },
        ],
      },
    ],
    // "old" was retired in favour of "a"; "gone" was retired with no replacement.
    currentId: (_vocabulary: string, id: string) => (id === "old" ? "a" : id),
    results,
  }) as unknown as FrameRead;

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
    shown
  );

  it("lists each wording, the fields that read a printed field and the values they read, most rows first, over the shown papers", () => {
    expect(graph.wordings.map((n) => [n.name, n.rows])).toEqual([["grade 3", 2], ["grade 4", 1], ["old alpha", 1], ["tiny", 1]]);
    expect(graph.fields.map((n) => [n.name, n.rows])).toEqual([["label", 4], ["label_alt", 1], ["size", 1]]);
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
    const none = mappingGraphOf(graphFrame([]), "sample", shown);
    expect([none.wordings, none.values, none.links]).toEqual([[], [], []]);
    expect(none.fields.map((n) => n.name)).toEqual(["label", "label_alt", "size"]);
    expect(mappingGraphOf(graphFrame([]), "nowhere", shown).fields).toEqual([]);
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
      shown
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
    const g = mappingGraphOf(graphFrame([result("p1", row("1", cell("label_printed", text(">5 mm")), cell("label", term("labels", "a", ">5 mm"))))]), "sample", shown);
    expect(g.links).toContainEqual({ from: "w:>5 mm", to: "f:label", rows: 1 });
    expect(g.links).toContainEqual({ from: "f:label", to: "v:labels:a", rows: 1 });
    expect([...traceOf(g, "w:>5 mm")!.links].sort()).toEqual(["f:label>v:labels:a", "w:>5 mm>f:label"]);
  });

  it("keeps a retired id with no replacement as a box of its own, never folded onto another entry", () => {
    const g = mappingGraphOf(graphFrame([result("p1", row("1", cell("label", term("labels", "gone", "lost wording"))))]), "sample", shown);
    expect(g.values.map((n) => [n.key, n.name])).toEqual([["v:labels:gone", "lost wording"]]);
  });

  it("holds hundreds of wordings, each counted, for a column to cut", () => {
    const rows = Array.from({ length: 300 }, (_, i) => row(`n${i}`, cell("label_printed", text(`wording ${i}`)), cell("label")));
    const big = mappingGraphOf(graphFrame([result("p1", ...rows)]), "sample", shown);
    expect(big.wordings).toHaveLength(300);
    expect(big.wordings.length).toBeGreaterThan(COLUMN_SHOWN);
  });
});
