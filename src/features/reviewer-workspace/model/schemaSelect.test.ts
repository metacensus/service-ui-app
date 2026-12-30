import { describe, expect, it } from "vitest";
import type { SchemaGroup } from "../types";
import {
  catalogOf,
  categoriesFor,
  categoryCountOf,
  listsFor,
  rowMatcher,
  selectionOfTermKeys,
  termCount,
  selectedTerms,
  TERM_COLORS,
  type PaperIndex,
} from "./schemaSelect";

const group = (name: string, labels: SchemaGroup["labels"]): SchemaGroup => ({
  name,
  title: name,
  depth: 0,
  fields: [],
  vocabularies: [...new Set(labels.map((label) => label.vocabulary))],
  labels,
});

const catalog = catalogOf([
  group("batch", []),
  group("sample", [
    { vocabulary: "sample.material", id: "clay", label: "Clay", aliases: [], fields: ["material", "alt_material"] },
    { vocabulary: "sample.material", id: "glass", label: "Glass", aliases: [], fields: ["material", "alt_material"] },
    { vocabulary: "sample.grade", id: "low", label: "Low", aliases: [], fields: ["grade"] },
  ]),
]);
const [clay, glass, low] = categoriesFor(catalog, "sample");

const paperIndex = (over: Partial<PaperIndex> = {}): PaperIndex => ({
  paper_id: "p1",
  row_count: 10,
  categories: { sample: { [clay.key]: 4 } },
  ...over,
});

const row = (fields: Record<string, unknown>) => ({ row_index: 0, fields, provenance: {} }) as never;

describe("catalogOf", () => {
  it("offers a group per entity, titled, with a category per entry of its labels", () => {
    expect(catalog.map((entry) => [entry.name, entry.title, entry.categories.length])).toEqual([
      ["batch", "batch", 0],
      ["sample", "sample", 3],
    ]);
    expect(clay).toEqual({
      key: "sample.material%2Fclay",
      label: "Clay",
      aliases: [],
      fields: ["material", "alt_material"],
      id: "clay",
    });
  });

  it("keeps each list of a table apart, with its entries and the fields holding it", () => {
    const two = catalogOf([
      group("item", [
        { vocabulary: "item.colour", id: "red", label: "Red", aliases: [], fields: ["colour", "tint"] },
        { vocabulary: "item.shape", id: "disc", label: "Disc", aliases: [], fields: ["shape"] },
        { vocabulary: "item.colour", id: "blue", label: "Blue", aliases: [], fields: ["colour", "tint"] },
      ]),
    ]);
    expect(listsFor(two, "item").map((list) => [list.vocabulary, list.fields, list.categories.map((c) => c.label)])).toEqual([
      ["item.colour", ["colour", "tint"], ["Red", "Blue"]],
      ["item.shape", ["shape"], ["Disc"]],
    ]);
    expect(categoriesFor(two, "item").map((c) => c.key)).toEqual(["item.colour%2Fred", "item.colour%2Fblue", "item.shape%2Fdisc"]);
  });

  it("holds one list for a table with one vocabulary and none for an unknown group", () => {
    expect(listsFor(catalog, "batch")).toEqual([]);
    expect(listsFor(catalog, "Paper")).toEqual([]);
  });

  it("keeps the separators of term keys and of the URL list out of a category key", () => {
    const [odd] = catalogOf([group("sample", [{ vocabulary: "a|b", id: "c,d", label: "Odd", aliases: [], fields: [] }])])[0].categories;
    expect(odd.key).not.toMatch(/[|,]/);
  });

  it("has no categories for an unknown group", () => {
    expect(categoriesFor(catalog, "Paper")).toEqual([]);
  });
});

describe("selectedTerms", () => {
  it("a chosen category becomes a term labelled by its entry, in the catalog's order", () => {
    const terms = selectedTerms({ sample: [low.key, clay.key] }, catalog);
    expect(terms.map((term) => [term.key, term.label])).toEqual([
      [`sample|${clay.key}`, "Clay"],
      [`sample|${low.key}`, "Low"],
    ]);
  });

  it("a Paper pick becomes its own term", () => {
    const terms = selectedTerms({ Paper: ["p9"] }, catalog, () => "P 9");
    expect(terms).toHaveLength(1);
    expect(terms[0]).toMatchObject({ group: "Paper", key: "Paper|p9", label: "P 9" });
  });
});

describe("termCount", () => {
  it("reads the paper's count for the term's category", () => {
    const [term] = selectedTerms({ sample: [clay.key] }, catalog);
    expect(termCount(paperIndex(), term)).toBe(4);
    expect(termCount(paperIndex({ categories: {} }), term)).toBe(0);
    expect(termCount(paperIndex({ categories: undefined }), term)).toBe(0);
  });

  it("a Paper term matches every finding of its paper and none of another", () => {
    const [term] = selectedTerms({ Paper: ["p1"] }, catalog);
    const [other] = selectedTerms({ Paper: ["p2"] }, catalog);
    expect(termCount(paperIndex(), term)).toBe(10);
    expect(termCount(paperIndex(), other)).toBe(0);
  });
});

describe("categoryCountOf", () => {
  const holding = paperIndex({ paper_id: "p1" });
  const lacking = paperIndex({ paper_id: "p2", categories: { sample: { [clay.key]: 0 } } });
  const unread = paperIndex({ paper_id: "p3", categories: undefined });

  it.each([
    ["held", [holding, lacking], [holding, lacking], { papers: 1, elsewhere: 0 }],
    ["not counted", [lacking, unread], [lacking, unread], { papers: undefined, elsewhere: 0 }],
    ["held while another paper is unread", [holding, unread], [holding, unread], { papers: 1, elsewhere: 0 }],
    ["none", [lacking], [lacking], { papers: 0, elsewhere: 0 }],
    ["elsewhere under One paper", [holding, lacking], [lacking], { papers: 0, elsewhere: 1 }],
    ["One paper whose own result is unread", [holding, unread], [unread], { papers: undefined, elsewhere: 1 }],
  ])("%s", (_, all, scoped, count) => {
    expect(categoryCountOf(all, scoped, "sample", clay.key)).toEqual(count);
  });
});

describe("rowMatcher", () => {
  it("matches a row whose field holds the entry's id, as one value or among several", () => {
    const match = rowMatcher(selectedTerms({ sample: [clay.key] }, catalog), "any", "p1");
    expect(match(row({ material: "clay" }))).toBe(true);
    expect(match(row({ material: ["glass", "clay"] }))).toBe(true);
    expect(match(row({ material: "glass" }))).toBe(false);
    expect(match(row({ other: "clay" }))).toBe(false);
  });

  it("matches on any of the fields holding the entry's vocabulary", () => {
    const match = rowMatcher(selectedTerms({ sample: [clay.key] }, catalog), "any", "p1");
    expect(match(row({ material: "glass", alt_material: "clay" }))).toBe(true);
  });

  it("ORs categories within a group", () => {
    const match = rowMatcher(selectedTerms({ sample: [clay.key, glass.key] }, catalog), "any", "p1");
    expect(match(row({ material: "glass" }))).toBe(true);
    expect(match(row({ material: "wood" }))).toBe(false);
  });

  it("any across groups ORs; all across groups ANDs", () => {
    const terms = selectedTerms({ sample: [clay.key, low.key], Paper: ["p1"] }, catalog);
    const grade = row({ grade: "low" });
    expect(rowMatcher(terms, "any", "p1")(grade)).toBe(true);
    expect(rowMatcher(terms, "all", "p1")(grade)).toBe(true);
    expect(rowMatcher(terms, "all", "p1")(row({ grade: "high" }))).toBe(false);
    expect(rowMatcher(terms, "all", "p2")(grade)).toBe(false);
  });

  it("a Paper term matches every row of its paper", () => {
    const terms = selectedTerms({ Paper: ["p1"] }, catalog);
    expect(rowMatcher(terms, "any", "p1")(row({}))).toBe(true);
    expect(rowMatcher(terms, "any", "p2")(row({}))).toBe(false);
  });
});

describe("term keys ↔ selection", () => {
  it("round-trips term keys through the selection, in order", () => {
    const keys = [`sample|${low.key}`, `sample|${clay.key}`, "Paper|p9"];
    const selection = selectionOfTermKeys(keys, catalog, ["p9"]);
    expect(selection).toEqual({ sample: [low.key, clay.key], Paper: ["p9"] });
    expect(selectedTerms(selection, catalog, (id) => id).map((term) => term.key)).toEqual([
      `sample|${clay.key}`,
      `sample|${low.key}`,
      "Paper|p9",
    ]);
  });

  it("resolves a key written as the group, then the vocabulary and id percent-encoded, to its category", () => {
    const selection = selectionOfTermKeys(["sample|sample.material%2Fclay", "sample|sample.grade%2Flow"], catalog, []);
    expect(selection).toEqual({ sample: [clay.key, low.key] });
  });

  it("drops unknown groups, categories and papers, keys with extra parts, and repeats", () => {
    const selection = selectionOfTermKeys(
      [
        "Bogus|a",
        "sample|bogus",
        `sample|${clay.key}|extra`,
        `sample|${clay.key}`,
        `sample|${clay.key}`,
        "Paper|p-missing",
        "Paper|p9",
        "Paper",
      ],
      catalog,
      ["p9"]
    );
    expect(selection).toEqual({ sample: [clay.key], Paper: ["p9"] });
  });
});

describe("TERM_COLORS", () => {
  it("holds the library's ten hue roles, in order", () => {
    expect(TERM_COLORS).toHaveLength(10);
    expect(TERM_COLORS[0]).toEqual({
      dot: "var(--mc-hue-1-dot)",
      soft: "var(--mc-hue-1-fill)",
      ring: "var(--mc-hue-1-line)",
      text: "var(--mc-hue-1-ink)",
    });
    expect(TERM_COLORS[9].dot).toBe("var(--mc-hue-10-dot)");
  });
});
