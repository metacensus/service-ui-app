import type { Result } from "@metacensus/library-api";

import type { FrameRead } from "../data/api-schema";
import { describe, expect, it } from "vitest";

import { levelsOf, recordTreeOf, rowsLabel } from "./schemaRecords";
import { tickWidthOf } from "./strip";
import type { SchemaGroup } from "../types";

const group = (name: string, depth: number): SchemaGroup => ({
  name,
  title: name.replace(/\b\w/g, (c) => c.toUpperCase()),
  depth,
  fields: [],
  vocabularies: [],
  labels: [],
});

// Two roots; "batch" has two children, the first with a child of its own.
const groups = [group("batch", 0), group("trial", 1), group("sample", 2), group("reading", 1), group("site", 0)];

const frameOf = (groups: SchemaGroup[], results: Result[] = []): FrameRead => ({
  sha256: "sha256:a1",
  version: "v1",
  summary: { field_count: 0, top_n: 10, fields: [] },
  groups,
  forms: new Map(),
  currentId: (_vocabulary: string, id: string) => id,
  paperIds: [],
  entities: [],
  results,
});

const result = (paperId: string, ...entities: string[]) =>
  ({
    id: `res-${paperId}`,
    topicId: "t",
    runId: "r",
    paperId,
    schemaVersion: "v1",
    evidence: [],
    rows: entities.map((entity, i) => ({ entity, key: `k${i}`, parentKey: "", cells: [] })),
  }) as Result;

describe("recordTreeOf", () => {
  const results = [result("p1", "batch", "trial", "trial", "sample"), result("p2", "batch", "trial", "site")];
  const all = new Set(["p1", "p2"]);

  it("places each table under its parent, in the frame's order", () => {
    const tree = recordTreeOf(frameOf(groups, results), all);
    expect(tree.roots).toEqual(["batch", "site"]);
    expect(tree.tables.get("batch")!.children).toEqual(["trial", "reading"]);
    expect(tree.tables.get("trial")).toMatchObject({ parent: "batch", children: ["sample"], title: "Trial" });
    expect(tree.tables.get("site")).toMatchObject({ parent: undefined, children: [] });
  });

  it("counts each table's rows over the shown papers' results", () => {
    const rows = (papers: string[]) => [...recordTreeOf(frameOf(groups, results), new Set(papers)).tables.values()].map((t) => t.rows);
    expect(rows(["p1", "p2"])).toEqual([2, 3, 1, 0, 1]);
    expect(rows(["p2"])).toEqual([1, 1, 0, 0, 1]);
    expect(rows([])).toEqual([0, 0, 0, 0, 0]);
  });

  it("gives each table its columns, filled over the shown papers' results", () => {
    const field = (name: string) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", missingReasons: [] });
    const entities = [{ name: "batch", parent: "", key: [], fields: [field("a"), field("b")] }] as FrameRead["entities"];
    const filled = (papers: string[]) =>
      recordTreeOf({ ...frameOf(groups, [{ ...result("p1", "batch"), rows: [{ entity: "batch", key: "k", parentKey: "", cells: [{ field: "a", values: [{ kind: "Text", text: "x" }] }] }] } as unknown as Result]), entities }, new Set(papers));
    expect(filled(["p1"]).tables.get("batch")!.columns.map((c) => [c.field, c.filled])).toEqual([["a", true], ["b", false]]);
    expect(filled([]).tables.get("batch")!.columns.map((c) => c.filled)).toEqual([false, false]);
    expect(filled(["p1"]).tables.get("site")!.columns).toEqual([]);
  });

  it("gives every table the one tick width the frame's largest table allows", () => {
    const field = (name: string) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", missingReasons: [] });
    const fields = (count: number) => Array.from({ length: count }, (_, i) => field(`f${i}`));
    const entities = [{ name: "batch", parent: "", key: [], fields: fields(6) }, { name: "site", parent: "", key: [], fields: fields(60) }] as FrameRead["entities"];
    const widths = [...recordTreeOf({ ...frameOf(groups), entities }, all).tables.values()].map((t) => t.tickWidth);
    expect(new Set(widths).size).toBe(1);
    expect(widths[0]).toBeCloseTo((174 - 59) / 60, 5);
  });

  it("draws a tick 3px wide where the largest table fits, and never under 1px", () => {
    expect(tickWidthOf(20, 174)).toBe(3);
    expect(tickWidthOf(0, 174)).toBe(3);
    expect(tickWidthOf(60, 174)).toBeCloseTo(115 / 60, 5);
    expect(tickWidthOf(500, 174)).toBe(1);
  });

  it("holds an empty tree for a frame with no entities", () => {
    expect(recordTreeOf(frameOf([], results), all)).toEqual({ tables: new Map(), roots: [] });
  });
});

describe("levelsOf", () => {
  const tree = recordTreeOf(frameOf(groups), new Set());

  it("shows the roots until a table is opened", () => {
    expect(levelsOf(tree, new Set())).toEqual([["batch", "site"]]);
  });

  it("adds the children of each opened table, and keeps opened siblings open", () => {
    expect(levelsOf(tree, new Set(["batch"]))).toEqual([["batch", "site"], ["trial", "reading"]]);
    expect(levelsOf(tree, new Set(["batch", "trial", "reading"]))).toEqual([["batch", "site"], ["trial", "reading"], ["sample"]]);
  });

  it("does not reach a table under a folded parent", () => {
    expect(levelsOf(tree, new Set(["trial"]))).toEqual([["batch", "site"]]);
  });
});

describe("rowsLabel", () => {
  it("carries its unit", () => {
    expect(rowsLabel(1)).toBe("1 row");
    expect(rowsLabel(0)).toBe("0 rows");
    expect(rowsLabel(2120)).toBe("2,120 rows");
  });
});
