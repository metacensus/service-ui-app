import { Value_Kind, type Result, type Value } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import type { SchemaGroup } from "../types";
import type { Column } from "./schemaColumns";
import { labelsOf, markOf, rowsOfEntity, shownOf } from "./schemaMarks";

type Row = Result["rows"][number];

const value = (kind: Value_Kind, rest: Partial<Value> = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...rest }) as Value;
const term = (id: string, printed = "") => value(Value_Kind.Term, { term: { vocabulary: "v", id, printed } });
const missing = (reason: string) => value(Value_Kind.Missing, { missing: reason });
const row = (cells: Record<string, Value[]>, entity = "e", key = "k"): Row =>
  ({ entity, key, parentKey: "", cells: Object.entries(cells).map(([field, values]) => ({ field, values })) }) as Row;

const column: Column = { field: "f", name: "f", printed: "p", filled: true, kind: "text" };
const plainColumn: Column = { field: "f", name: "f", printed: undefined, filled: true, kind: "text" };
const same = (_vocabulary: string, id: string) => id;
const labels = labelsOf([{ labels: [{ vocabulary: "v", id: "a", label: "Alpha", aliases: [], fields: [] }] }] as unknown as SchemaGroup[]);

describe("markOf", () => {
  it("1: a Term with an id is read into a value, ahead of every other rule", () => {
    expect(markOf(row({ f: [term("a"), missing("x"), value(Value_Kind.Text, { text: "t" })] }), column)).toEqual({ mark: "read" });
  });
  it("2: a Term with no id is waiting for a value", () => {
    expect(markOf(row({ f: [term("", "wording")] }), column)).toEqual({ mark: "waiting" });
  });
  it("3: a Missing field with a value in its printed field is printed, not read", () => {
    expect(markOf(row({ f: [missing("not_reported")], p: [value(Value_Kind.Text, { text: "w" })] }), column)).toEqual({ mark: "printed" });
  });
  it("3: a printed field that is itself Missing, or a column with none, leaves the gap", () => {
    expect(markOf(row({ f: [missing("r1")], p: [missing("r2")] }), column)).toEqual({ mark: "gap", reason: "r1" });
    expect(markOf(row({ f: [missing("r1")], p: [value(Value_Kind.Text, { text: "w" })] }), plainColumn)).toEqual({ mark: "gap", reason: "r1" });
  });
  it("4: a Missing value is a gap with its reason", () => {
    expect(markOf(row({ f: [missing("not_reported")] }), column)).toEqual({ mark: "gap", reason: "not_reported" });
  });
  it("5: a Number or Quantity is a number", () => {
    expect(markOf(row({ f: [value(Value_Kind.Number, { number: "2" })] }), column)?.mark).toBe("number");
    expect(markOf(row({ f: [value(Value_Kind.Quantity)] }), column)?.mark).toBe("number");
  });
  it("6: Text or a Flag is text", () => {
    expect(markOf(row({ f: [value(Value_Kind.Text, { text: "t" })] }), column)?.mark).toBe("text");
    expect(markOf(row({ f: [value(Value_Kind.Flag, { flag: true })] }), column)?.mark).toBe("text");
  });
  it("3: an absent or empty field cell with a value in the printed field is printed, not read", () => {
    expect(markOf(row({ p: [value(Value_Kind.Text, { text: "w" })] }), column)).toEqual({ mark: "printed" });
    expect(markOf(row({ f: [], p: [value(Value_Kind.Text, { text: "w" })] }), column)).toEqual({ mark: "printed" });
  });
  it("an empty Text or Number is no value: it draws no mark and gives way to a printed value", () => {
    expect(markOf(row({ f: [value(Value_Kind.Text, { text: "" })] }), column)).toBeUndefined();
    expect(markOf(row({ f: [value(Value_Kind.Number, { number: "" })] }), column)).toBeUndefined();
    expect(markOf(row({ f: [value(Value_Kind.Text, { text: "" })], p: [value(Value_Kind.Text, { text: "w" })] }), column)).toEqual({ mark: "printed" });
  });
  it("7: an absent cell, or one empty in both fields, has no mark", () => {
    expect(markOf(row({}), column)).toBeUndefined();
    expect(markOf(row({ f: [], p: [] }), column)).toBeUndefined();
  });
});

describe("shownOf", () => {
  it("shows a value by its label, with a differing printed wording", () => {
    expect(shownOf(row({ f: [term("a", "alpha-ish")] }), column, labels, same)).toEqual({ mark: "read", label: "Alpha", wording: "alpha-ish" });
    expect(shownOf(row({ f: [term("a", "Alpha")] }), column, labels, same)?.wording).toBeUndefined();
  });
  it("shows every value a cell holds by its label, joined", () => {
    const two = labelsOf([{ labels: [{ vocabulary: "v", id: "a", label: "Alpha" }, { vocabulary: "v", id: "b", label: "Beta" }] }] as unknown as SchemaGroup[]);
    expect(shownOf(row({ f: [term("a", "alpha-ish"), term("b", "beta-ish")] }), column, two, same)).toEqual({ mark: "read", label: "Alpha, Beta", wording: "alpha-ish, beta-ish" });
  });
  it("falls back to the printed wording, then the id, for an entry the groups do not hold", () => {
    expect(shownOf(row({ f: [term("zz", "kept")] }), column, labels, same)?.label).toBe("kept");
    expect(shownOf(row({ f: [term("zz")] }), column, labels, same)?.label).toBe("zz");
  });
  it("reads a retired id by the entry it was replaced by", () => {
    const replaced = (_vocabulary: string, id: string) => (id === "old" ? "a" : id);
    expect(shownOf(row({ f: [term("old", "ancient")] }), column, labels, replaced)).toEqual({ mark: "read", label: "Alpha", wording: "ancient" });
  });
  it("shows a waiting request's wording and a printed field's wording", () => {
    expect(shownOf(row({ f: [term("", "asked")] }), column, labels, same)).toEqual({ mark: "waiting", wording: "asked" });
    expect(shownOf(row({ f: [missing("m")], p: [value(Value_Kind.Text, { text: "w" })] }), column, labels, same)).toEqual({ mark: "printed", wording: "w" });
  });
  it("shows a gap's reason and a number or text as printed", () => {
    expect(shownOf(row({ f: [missing("not_reported")] }), column, labels, same)).toEqual({ mark: "gap", reason: "not_reported" });
    expect(shownOf(row({ f: [value(Value_Kind.Quantity, { quantity: { asPrinted: "33.3%", scale: "", value: "33.3" } as never })] }), column, labels, same)?.text).toBe("33.3%");
    expect(shownOf(row({ f: [value(Value_Kind.Text, { text: "t" })] }), column, labels, same)).toEqual({ mark: "text", text: "t" });
  });
});

describe("rowsOfEntity", () => {
  const result = (paperId: string, rows: Row[]) => ({ paperId, rows }) as Result;
  const results = [result("p1", [row({}, "e", "a"), row({}, "x", "b")]), result("p2", [row({}, "e", "c")]), result("p3", [row({}, "e", "d")])];
  it("takes the entity's rows of the shown papers with their paper's id, in result then row order", () => {
    expect(rowsOfEntity(results, new Set(["p3", "p1"]), "e").map(({ paperId, row }) => [paperId, row.key])).toEqual([
      ["p1", "a"],
      ["p3", "d"],
    ]);
  });
});
