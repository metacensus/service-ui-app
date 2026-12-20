import { Value_Kind, type Result, type ResultRow, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { rowsOf } from "../data/api";
import { locateCell } from "./cells";
import { batchRun } from "./drilldown/fixtures";

const row = (key: string, parentKey = ""): ResultRow => ({ entity: "E", key, parentKey, cells: [] });
const result = (paperId: string, rows: ResultRow[]): Result => ({ id: `res-${paperId}`, paperId, evidence: [], rows }) as unknown as Result;

const run = { frames: [] } as unknown as Run;

const RESULTS = [
  result("p1", [row("study"), row("arm-a", "study"), row("arm-b", "study")]),
  result("p2", [row("study2"), row("arm-c", "study2")]),
];

describe("locating a cited cell", () => {
  it("is the finding for a row without children", () => {
    expect(locateCell(RESULTS, { rowId: "arm-b", field: "n" }, run)).toEqual({ paperId: "p1", rowIndex: 1, field: "n" });
    expect(locateCell(RESULTS, { rowId: "arm-c", field: "n" }, run)).toEqual({ paperId: "p2", rowIndex: 0, field: "n" });
  });

  it("is the first finding beneath a row that has children", () => {
    expect(locateCell(RESULTS, { rowId: "study", field: "design" }, run)).toEqual({ paperId: "p1", rowIndex: 0, field: "design" });
  });

  it("is nothing for a row no result holds", () => {
    expect(locateCell(RESULTS, { rowId: "gone", field: "n" }, run)).toBeNull();
  });

  it("ends on a malformed cycle", () => {
    expect(locateCell([result("p3", [row("a", "b"), row("b", "a")])], { rowId: "z", field: "n" }, run)).toBeNull();
  });

  it("names a cell of a field two entities share by the name its finding holds it under", () => {
    const text = (t: string) => ({ kind: Value_Kind.Text, text: t, number: "", flag: false, missing: "" });
    const cells = (field: string, n: string) => [
      { field, values: [{ ...text(""), kind: Value_Kind.Number, number: n }], evidenceKeys: ["e1"], derivations: [] },
    ];
    const held = {
      ...result("p4", [
        { entity: "batch", key: "b1", parentKey: "", cells: cells("n", "40") },
        { entity: "sample", key: "s1", parentKey: "b1", cells: cells("n", "12") },
      ]),
      schemaVersion: "v2",
      evidence: [{ key: "e1", kind: "Quote", ref: "", at: "Methods", text: "Forty in the lot." }],
    } as unknown as Result;
    const place = locateCell([held], { rowId: "b1", field: "n" }, batchRun)!;
    expect(place.field).toBe("batch.n");
    const row = rowsOf(held, batchRun)[place.rowIndex]!;
    expect(row.fields[place.field]).toBe(40);
    expect(row.provenance[place.field]?.sources).toMatchObject([{ quote: "Forty in the lot." }]);
  });
});
