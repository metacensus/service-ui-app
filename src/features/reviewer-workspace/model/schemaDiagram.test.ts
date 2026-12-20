import { describe, expect, it } from "vitest";
import {
  buildDiagramSections,
  buildFieldStatsView,
  formatFillRate,
  paperCountOf,
  type SchemaDiagramNode,
} from "./schemaDiagram";
import type { SchemaGroup } from "../types";
import type {
  SchemaExplorerModel,
  SchemaFieldView,
} from "./schemaView";

function fieldView(name: string, overrides = {}): SchemaFieldView {
  return {
    name,
    fillRate: 0.5,
    field: {
      type: "string",
      papers_populating: 10,
      distinct_values: 3,
      top_values: [],
      ...overrides,
    },
  } as unknown as SchemaFieldView;
}

const modelWith = (names: string[]) =>
  ({
    fields: names.map((name) => fieldView(name)),
  }) as unknown as SchemaExplorerModel;

const fieldNames = (nodes: SchemaDiagramNode[]) =>
  nodes.flatMap((n) => (n.kind === "field" ? [n.view.name] : []));

const batch: SchemaGroup = {
  name: "batch",
  title: "Batch",
  depth: 0,
  fields: ["material", "family"],
  vocabularies: ["batch.material"],
  labels: [
    { vocabulary: "batch.material", id: "clay", label: "Clay", aliases: [], fields: ["material"] },
    { vocabulary: "batch.material", id: "glass", label: "Glass", aliases: [], fields: ["material"] },
  ],
};

describe("diagram sections", () => {
  it("holds one label node per entry of the group's vocabularies, before its fields", () => {
    const sections = buildDiagramSections(modelWith(["material", "family"]), batch);
    expect(sections.map((s) => s.title)).toEqual(["Standardized labels", "Schema fields"]);
    expect(sections[0].nodes).toEqual([
      { kind: "label", key: "batch.material:clay", vocabulary: "batch.material", id: "clay", label: "Clay", aliases: [], fields: ["material"] },
      { kind: "label", key: "batch.material:glass", vocabulary: "batch.material", id: "glass", label: "Glass", aliases: [], fields: ["material"] },
    ]);
    expect(fieldNames(sections[1].nodes)).toEqual(["material", "family"]);
  });

  it("lists the labels under one part per vocabulary the group's fields hold, with its entry count", () => {
    const group = {
      ...batch,
      vocabularies: ["batch.material", "batch.grade", "batch.additive"],
      labels: [
        ...batch.labels,
        { vocabulary: "batch.grade", id: "low", label: "Low", aliases: [], fields: ["grade"] },
      ],
    };
    const sections = buildDiagramSections(modelWith([]), group);
    expect(sections[0].parts?.map((p) => [p.title, p.nodes.map((n) => n.key)])).toEqual([
      ["batch.material · 2 entries", ["batch.material:clay", "batch.material:glass"]],
      ["batch.grade · 1 entry", ["batch.grade:low"]],
      ["batch.additive · no entries", []],
    ]);
    expect(sections[0].nodes).toHaveLength(3);
  });

  it("names every vocabulary the group's fields hold, each with no entries when the run serves none", () => {
    const sections = buildDiagramSections(modelWith(["material", "family"]), {
      ...batch,
      vocabularies: ["batch.material", "batch.grade"],
      labels: [],
    });
    expect(sections.map((s) => s.title)).toEqual(["Standardized labels", "Schema fields"]);
    expect(sections[0].parts?.map((p) => p.title)).toEqual([
      "batch.material · no entries",
      "batch.grade · no entries",
    ]);
  });

  it("says the labels could not be read, in place of an entry count, when the vocabularies failed", () => {
    const sections = buildDiagramSections(
      modelWith(["material"]),
      { ...batch, vocabularies: ["batch.material", "batch.grade"], labels: [] },
      { vocabulariesFailed: true }
    );
    expect(sections[0].parts?.map((p) => p.title)).toEqual([
      "batch.material · labels could not be read",
      "batch.grade · labels could not be read",
    ]);
  });

  it("claims nothing for a group whose fields name no vocabulary", () => {
    const group = { ...batch, name: "trial", fields: ["phase"], vocabularies: [], labels: [] };
    expect(buildDiagramSections(modelWith(["phase"]), group).map((s) => s.title)).toEqual(["Schema fields"]);
  });

  it("leaves out a section with no nodes", () => {
    const group = { ...batch, name: "trial", fields: [], vocabularies: [], labels: [] };
    expect(buildDiagramSections(modelWith([]), group)).toEqual([]);
  });
});

describe("fill-rate formatting", () => {
  it("formats whole percent, sub-one-percent and full", () => {
    expect(formatFillRate(0.5476)).toBe("55%");
    expect(formatFillRate(0.003)).toBe("<1%");
    expect(formatFillRate(1)).toBe("100%");
  });
});

describe("stats helpers", () => {
  it("caps top values at 5", () => {
    const values = Array.from({ length: 8 }, (_, i) => ({
      value: `v${i}`,
      count: 8 - i,
    }));
    expect(
      buildFieldStatsView(fieldView("x", { top_values: values }), 43).topValues
    ).toHaveLength(5);
  });

  it("builds the stats view in the run's units", () => {
    const view = fieldView("n_events", {
      type: "integer",
      papers_populating: 43,
      distinct_values: 572,
      top_values: [
        { value: "0", count: 1124 },
        { value: "1", count: 879 },
      ],
    });
    view.fillRate = 0.5476;
    const stats = buildFieldStatsView(view, 43);
    expect(stats.fillRate).toBe("55%");
    expect(stats.papersPopulating).toBe("43 of 43");
    expect(stats.topValues[0]).toEqual({
      value: "0",
      formattedCount: "1,124",
    });
  });
});

describe("labels by use", () => {
  const form = (...paperIds: string[]) => ({ paperIds });
  const long: SchemaGroup = {
    ...batch,
    vocabularies: ["batch.material"],
    labels: Array.from({ length: 20 }, (_, i) => ({
      vocabulary: "batch.material",
      id: `m${i}`,
      label: `Material ${i}`,
      aliases: i === 9 ? ["Stuff"] : [],
      fields: ["material"],
    })),
  };
  const forms = new Map([
    ["batch.material:m3", [form("p1", "p2"), form("p2", "p3")]],
    ["batch.material:m1", [form("p1")]],
  ]);
  const part = (options = {}) => buildDiagramSections(modelWith([]), long, { forms, ...options })[0].parts![0];

  it("counts a label's papers once across its printed forms", () => {
    expect(paperCountOf([form("p1", "p2"), form("p2", "p3")])).toBe(3);
    expect(paperCountOf([])).toBe(0);
  });

  it("leads a long vocabulary with the labels papers use, most papers first, and holds the rest back", () => {
    const shown = part();
    expect(shown.title).toBe("batch.material · 2 of 20 in use");
    expect(shown.nodes.map((n) => [n.key, n.kind === "label" && n.papers])).toEqual([
      ["batch.material:m3", 3],
      ["batch.material:m1", 1],
    ]);
    expect(shown).toMatchObject({ held: 18, unsettled: false });
  });

  it("lists the unused labels once the part is opened; while results are read, a label with no papers yet is not counted as unused", () => {
    const opened = part({ open: new Set(["batch.material"]), counting: true });
    expect(opened.title).toBe("batch.material · 2 of 20 in use so far");
    expect(opened.unsettled).toBe(true);
    expect(opened.nodes).toHaveLength(20);
    expect(opened.nodes.at(-1)).toMatchObject({ papers: undefined });
    expect(part({ open: new Set(["batch.material"]) }).nodes.at(-1)).toMatchObject({ papers: 0 });
    expect(opened.nodes.slice(0, 2).map((n) => n.key)).toEqual(["batch.material:m3", "batch.material:m1"]);
  });

  it("narrows a short vocabulary by a query too", () => {
    const sections = buildDiagramSections(modelWith([]), batch, { query: "gla" });
    expect(sections[0].parts![0].nodes.map((n) => n.key)).toEqual(["batch.material:glass"]);
  });

  it("lists the matches of a query, an alias included, and keeps the selected label", () => {
    const found = part({ query: "stuff", selected: "batch.material:m1" });
    expect(found.title).toBe("batch.material · 1 match");
    expect(found.nodes.map((n) => n.key)).toEqual(["batch.material:m9", "batch.material:m1"]);
  });

  it("offers the search only where a vocabulary is long, and reads no use before the results are", () => {
    expect(buildDiagramSections(modelWith([]), long)[0].searchable).toBe(true);
    expect(buildDiagramSections(modelWith([]), batch)[0].searchable).toBe(false);
    expect(buildDiagramSections(modelWith([]), long)[0].parts![0].title).toBe("batch.material · 20 entries");
  });
});
