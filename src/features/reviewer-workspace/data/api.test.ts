import {
  ResultEvidence_Kind,
  Value_Kind,
  type Paper,
  type Result,
  type ResultSummary,
  type Run,
  type Value,
  type Vocabulary,
} from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { resultsQuery, runsQuery } from "@/features/extraction";
import { rowMatcher, termOf, type Catalog } from "../model/schemaSelect";
import { categoryCountsOf, fetchSchemaIndex, withCategoryCounts, labelsOf, manifestOf, rowsOf, type ReviewReader } from "./api";

const value = (v: Partial<Value> & Pick<Value, "kind">): Value => ({
  text: "",
  number: "",
  flag: false,
  missing: "",
  ...v,
});

const run = {
  id: "run-1",
  recorded: "2026-01-02T00:00:00Z",
  topicId: "topic-1",
  papers: [],
  frames: [
    {
      version: "v1",
      sha256: "",
      entities: [
        {
          name: "group",
          parent: "",
          key: [],
          fields: [{ name: "colour_id", vocabulary: "colours" }, { name: "size" }],
        },
      ],
    },
  ],
} as unknown as Run;

const result: Result = {
  id: "result-a",
  topicId: "topic-1",
  runId: "run-1",
  paperId: "paper-a",
  schemaVersion: "v1",
  evidence: [
    { key: "e1", kind: ResultEvidence_Kind.Quote, ref: "", at: "Methods", text: "A quoted passage." },
    { key: "e2", kind: ResultEvidence_Kind.Table, ref: "2", at: "row 3, column 1", text: "12" },
  ],
  rows: [
    {
      entity: "group",
      key: "g1",
      parentKey: "",
      cells: [{ field: "colour_id", values: [value({ kind: Value_Kind.Term, term: { vocabulary: "colours", id: "red", printed: "Red" } })], evidenceKeys: ["e1"], derivations: [] }],
    },
    {
      entity: "finding",
      key: "f1",
      parentKey: "g1",
      cells: [
        { field: "size", values: [value({ kind: Value_Kind.Number, number: "12" })], evidenceKeys: ["e2"], derivations: [] },
        { field: "ratio", values: [value({ kind: Value_Kind.Missing, missing: "not_reported" })], evidenceKeys: [], derivations: [] },
      ],
    },
    {
      entity: "finding",
      key: "f2",
      parentKey: "g1",
      cells: [{ field: "tags", values: [value({ kind: Value_Kind.Text, text: "x" }), value({ kind: Value_Kind.Flag, flag: true })], evidenceKeys: [], derivations: [] }],
    },
  ],
};

const summaries: ResultSummary[] = [{ id: "result-a", paperId: "paper-a", schemaVersion: "v1", rows: 3 }];
const papers = [{ id: "paper-a", publication: { title: "Paper A" } }] as unknown as Paper[];

describe("rowsOf", () => {
  it("gives one row per finding, its parent's cells beneath its own", () => {
    const rows = rowsOf(result);
    expect(rows.map((r) => r.row_index)).toEqual([0, 1]);
    expect(rows[0].identity).toEqual({ document_id: "paper-a" });
    expect(rows[0].fields).toEqual({ colour_id: "red", size: 12, ratio: null });
    expect(rows[1].fields).toEqual({ colour_id: "red", tags: ["x", true] });
  });

  it("cites each cell's evidence, and marks a cell without any as derived", () => {
    const [first] = rowsOf(result);
    expect(first.provenance.colour_id).toMatchObject({
      type: "paper",
      sources: [{ key: "e1", kind: "Quote", quote: "A quoted passage.", location: "Methods", page: 0 }],
      rules: [],
    });
    expect(first.provenance.size.sources).toMatchObject([{ quote: "12", location: "Table 2, row 3, column 1", page: 0 }]);
    expect(first.provenance.ratio).toMatchObject({ type: "derived", sources: [], rules: [], missing_reason: "not reported" });
  });
});

describe("manifestOf", () => {
  it("lists each paper with a result, by its publication's title", () => {
    const manifest = manifestOf(run, summaries, papers);
    expect(manifest.run_id).toBe("run-1");
    expect(manifest.schema_version).toBe("v1");
    expect(manifest.papers).toEqual([
      expect.objectContaining({ paper_id: "paper-a", title: "Paper A", row_count: 3, pdf_available: false }),
    ]);
  });

  it("points a paper the run read from a file at that file", () => {
    const read = { ...run, papers: [{ paperId: "paper-a", publicationFileId: "file-1" }] } as unknown as Run;
    const withPublication = [{ ...papers[0], publicationId: "pub-1" }] as unknown as Paper[];
    expect(manifestOf(read, summaries, withPublication).papers[0]).toEqual(
      expect.objectContaining({ pdf: "/metacensus/api/v1/publication/pub-1/file/file-1", pdf_available: true })
    );
  });

  it("names a paper without a record by its id", () => {
    expect(manifestOf(run, summaries, []).papers[0].title).toBe("paper-a");
  });
});

const catalog: Catalog = [
  {
    name: "group",
    title: "Group",
    categories: [
      { key: "colours%2Fred", label: "Red", fields: ["colour_id"], id: "red" },
      { key: "colours%2Fblue", label: "Blue", fields: ["colour_id"], id: "blue" },
    ],
  },
];

describe("categoryCountsOf", () => {
  it("counts the findings whose fields hold a category's entry, as rowMatcher matches them", () => {
    expect(categoryCountsOf(catalog, result)).toEqual({ group: { "colours%2Fred": 2, "colours%2Fblue": 0 } });
  });
});

describe("categoryCountsOf against rowMatcher", () => {
  const finding = (key: string, fields: Record<string, Value[]>) => ({
    entity: "finding",
    key,
    parentKey: "",
    cells: Object.entries(fields).map(([field, values]) => ({ field, values, evidenceKeys: [], derivations: [] })),
  });
  const text = (t: string) => value({ kind: Value_Kind.Text, text: t });
  const multi: Result = {
    ...result,
    evidence: [],
    rows: [
      finding("a", { tags: [text("x"), text("y")] }),
      finding("b", { tags: [text("x")], other: [text("x")] }),
      finding("c", { other: [text("y")] }),
      finding("d", { size: [value({ kind: Value_Kind.Number, number: "3" })] }),
    ],
  };
  const shared: Catalog = [
    {
      name: "one",
      title: "One",
      categories: [
        { key: "v1%2Fx", label: "X", fields: ["tags", "other"], id: "x" },
        { key: "v1%2Fy", label: "Y", fields: ["tags"], id: "y" },
      ],
    },
    { name: "two", title: "Two", categories: [{ key: "v2%2Fx", label: "X", fields: ["tags"], id: "x" }] },
  ];

  it("gives the counts rowMatcher gives over the same rows", () => {
    const rows = rowsOf(multi);
    const expected = Object.fromEntries(
      shared.map(({ name, categories }) => [
        name,
        Object.fromEntries(
          categories.map((c) => [c.key, rows.filter(rowMatcher([termOf(name, c)], "any", multi.paperId)).length])
        ),
      ])
    );
    expect(categoryCountsOf(shared, multi)).toEqual(expected);
    expect(expected).toEqual({ one: { "v1%2Fx": 2, "v1%2Fy": 1 }, two: { "v2%2Fx": 2 } });
  });
});

describe("labelsOf", () => {
  it("labels a field's ids from the vocabulary its frame names", () => {
    const colours = { name: "colours", entries: [{ id: "red", label: "Red" }] } as unknown as Vocabulary;
    expect(labelsOf(run, [colours]).id_labels).toEqual({ colour_id: { red: "Red" } });
  });
});

describe("the reads", () => {
  const reader = (): ReviewReader => ({
    listPapers: vi.fn(async () => papers),
  });
  const served = () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(runsQuery("topic-1").queryKey, [run]);
    queryClient.setQueryData(resultsQuery("topic-1", "run-1").queryKey, summaries);
    return queryClient;
  };

  it("indexes every paper of the run, its categories not yet counted", async () => {
    const index = await fetchSchemaIndex(served(), "topic-1", "run-1", reader());
    expect(index.papers.map((p) => [p.paper_id, p.row_count])).toEqual([["paper-a", 3]]);
    expect(index.papers[0]).not.toHaveProperty("categories");
  });

  it("counts a paper's categories once its result is read, and leaves the others uncounted", async () => {
    const index = await fetchSchemaIndex(served(), "topic-1", "run-1", reader());
    const two = { ...index, papers: [...index.papers, { ...index.papers[0], paper_id: "paper-b" }] };
    const counted = withCategoryCounts(two, catalog, [result, undefined]);
    expect(counted.papers[0].categories).toEqual({ group: { "colours%2Fred": 2, "colours%2Fblue": 0 } });
    expect(counted.papers[1]).not.toHaveProperty("categories");
  });

  it("counts a result once per catalog, however often the results are counted", async () => {
    const index = await fetchSchemaIndex(served(), "topic-1", "run-1", reader());
    const own: Catalog = structuredClone(catalog);
    const first = withCategoryCounts(index, own, [result]);
    const again = withCategoryCounts(index, own, [result]);
    expect(again.papers[0].categories).toBe(first.papers[0].categories);
    expect(withCategoryCounts(index, structuredClone(catalog), [result]).papers[0].categories).not.toBe(first.papers[0].categories);
  });

  it("rejects a run the topic does not hold", async () => {
    await expect(fetchSchemaIndex(served(), "topic-1", "run-2", reader())).rejects.toThrow("No run run-2");
  });
});

describe("rowsOf over a frame whose entities share a field name", () => {
  const frame = {
    version: "v2",
    sha256: "",
    entities: [
      { name: "batch", parent: "", key: ["label"], fields: [{ name: "label" }, { name: "n" }] },
      { name: "sample", parent: "batch", key: ["code"], fields: [{ name: "code" }, { name: "n" }, { name: "reading" }] },
    ],
  };
  const shared = { ...run, frames: [frame] } as unknown as Run;
  const quantity = value({
    kind: Value_Kind.Quantity,
    quantity: {
      asPrinted: "1.2-3.4",
      scale: "ratio",
      value: "",
      lower: { asPrinted: "1.2", value: "1.2" },
      upper: { asPrinted: "3.4", value: "3.4" },
    },
  });
  const cell = (field: string, v: Value) => ({ field, values: [v], evidenceKeys: [], derivations: [] });
  const number = (n: string) => value({ kind: Value_Kind.Number, number: n });
  const text = (t: string) => value({ kind: Value_Kind.Text, text: t });
  const nested: Result = {
    ...result,
    schemaVersion: "v2",
    evidence: [],
    rows: [
      { entity: "batch", key: "b1", parentKey: "", cells: [cell("label", text("Lot A")), cell("n", number("40"))] },
      { entity: "sample", key: "s1", parentKey: "b1", cells: [cell("code", text("S-1")), cell("n", number("12")), cell("reading", quantity)] },
    ],
  };

  it("keeps a group's field and a finding's field of one name each under its entity", () => {
    const [row] = rowsOf(nested, shared);
    expect(row.fields).toMatchObject({ label: "Lot A", "batch.n": 40, code: "S-1", "sample.n": 12 });
    expect(row.fields).not.toHaveProperty("n");
    expect(row.provenance).toHaveProperty(["batch.n"]);
    expect(row.provenance).toHaveProperty(["sample.n"]);
  });

  it("records the rows a finding is read from, each with its key and fields by name", () => {
    const [row] = rowsOf(nested, shared);
    expect(row.lineage).toEqual([
      { entity: "batch", key: "b1", keyFields: ["label"], fields: ["label", "batch.n"] },
      { entity: "sample", key: "s1", keyFields: ["code"], fields: ["code", "sample.n", "reading"] },
    ]);
  });

  it("keeps a quantity's scale and bounds", () => {
    const [row] = rowsOf(nested, shared);
    expect(row.fields.reading).toEqual({
      asPrinted: "1.2-3.4",
      scale: "ratio",
      value: "",
      lower: { asPrinted: "1.2", value: "1.2" },
      upper: { asPrinted: "3.4", value: "3.4" },
    });
  });

  it("names the shared field the same way without the run's frame", () => {
    const [row] = rowsOf(nested);
    expect(Object.keys(row.fields)).toEqual(["label", "batch.n", "code", "sample.n", "reading"]);
  });

  it("labels a vocabulary's ids under the qualified name", () => {
    const withVocabulary = {
      ...shared,
      frames: [{ ...frame, entities: [{ ...frame.entities[0], fields: [{ name: "label" }, { name: "n", vocabulary: "sizes" }] }, frame.entities[1]] }],
    } as unknown as Run;
    const sizes = { name: "sizes", entries: [{ id: "40", label: "Forty" }] } as unknown as Vocabulary;
    expect(labelsOf(withVocabulary, [sizes]).id_labels).toEqual({ "batch.n": { "40": "Forty" } });
  });
});
