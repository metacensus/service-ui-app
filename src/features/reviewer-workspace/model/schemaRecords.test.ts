import type { Result } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import { columnsOf, recordTreeOf, rowsLabel } from "./schemaRecords";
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
    const tree = recordTreeOf(groups, results, all);
    expect(tree.roots).toEqual(["batch", "site"]);
    expect(tree.tables.get("batch")!.children).toEqual(["trial", "reading"]);
    expect(tree.tables.get("trial")).toMatchObject({ parent: "batch", children: ["sample"], title: "Trial" });
    expect(tree.tables.get("site")).toMatchObject({ parent: undefined, children: [] });
  });

  it("counts each table's rows over the shown papers' results", () => {
    const rows = (papers: string[]) => [...recordTreeOf(groups, results, new Set(papers)).tables.values()].map((t) => t.rows);
    expect(rows(["p1", "p2"])).toEqual([2, 3, 1, 0, 1]);
    expect(rows(["p2"])).toEqual([1, 1, 0, 0, 1]);
    expect(rows([])).toEqual([0, 0, 0, 0, 0]);
  });

  it("holds an empty tree for a frame with no entities", () => {
    expect(recordTreeOf([], results, all)).toEqual({ tables: new Map(), roots: [] });
  });
});

describe("columnsOf", () => {
  const tree = recordTreeOf(groups, [], new Set());

  it("shows the roots until a table is opened", () => {
    expect(columnsOf(tree, new Set())).toEqual([["batch", "site"]]);
  });

  it("adds the children of each opened table, and keeps opened siblings open", () => {
    expect(columnsOf(tree, new Set(["batch"]))).toEqual([["batch", "site"], ["trial", "reading"]]);
    expect(columnsOf(tree, new Set(["batch", "trial", "reading"]))).toEqual([["batch", "site"], ["trial", "reading"], ["sample"]]);
  });

  it("does not reach a table under a folded parent", () => {
    expect(columnsOf(tree, new Set(["trial"]))).toEqual([["batch", "site"]]);
  });
});

describe("rowsLabel", () => {
  it("carries its unit", () => {
    expect(rowsLabel(1)).toBe("1 row");
    expect(rowsLabel(0)).toBe("0 rows");
    expect(rowsLabel(2120)).toBe("2,120 rows");
  });
});
