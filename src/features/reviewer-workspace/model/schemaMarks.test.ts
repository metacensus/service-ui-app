import { Value_Kind, type Result, type Value } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { describe, expect, it } from "vitest";

import type { Column } from "./schemaColumns";
import { markOf, rowsOfEntity, shownOf } from "./schemaMarks";

type Row = Result["rows"][number];

const value = (kind: Value_Kind, rest: Partial<Value> = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...rest }) as Value;
const term = (id: string, printed = "") => value(Value_Kind.Term, { term: { vocabulary: "v", id, printed } });
const missing = (reason: string) => value(Value_Kind.Missing, { missing: reason });
const row = (cells: Record<string, Value[]>, entity = "e", key = "k"): Row =>
  ({ entity, key, parentKey: "", cells: Object.entries(cells).map(([field, values]) => ({ field, values })) }) as Row;

const column: Column = { field: "f", name: "f", printed: "p", filled: true, kind: "text" };
const plainColumn: Column = { field: "f", name: "f", printed: undefined, filled: true, kind: "text" };
const terms = runTerms({
  vocabularies: [
    {
      name: "v",
      entries: [{ id: "a", label: "Alpha" }],
      retired: [
        { oldId: "old", reason: "merged", replacedBy: "a" },
        { oldId: "lost", reason: "merged", replacedBy: "" },
      ],
    },
  ],
});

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
    expect(shownOf(row({ f: [term("a", "alpha-ish")] }), column, terms)).toEqual({ mark: "read", label: "Alpha", wording: "alpha-ish" });
    expect(shownOf(row({ f: [term("a", "Alpha")] }), column, terms)?.wording).toBeUndefined();
  });
  it("falls back to the printed wording, then a plain word, never the id, for an entry the groups do not hold", () => {
    expect(shownOf(row({ f: [term("zz", "kept")] }), column, terms)?.label).toBe("kept");
    expect(shownOf(row({ f: [term("zz")] }), column, terms)?.label).toBe("Unknown term");
  });
  it("reads a retired id by the entry it was replaced by", () => {
    expect(shownOf(row({ f: [term("old", "ancient")] }), column, terms)).toEqual({ mark: "read", label: "Alpha", wording: "ancient" });
  });
  it("shows a waiting request's wording and a printed field's wording", () => {
    expect(shownOf(row({ f: [term("", "asked")] }), column, terms)).toEqual({ mark: "waiting", wording: "asked" });
    expect(shownOf(row({ f: [missing("m")], p: [value(Value_Kind.Text, { text: "w" })] }), column, terms)).toEqual({ mark: "printed", wording: "w" });
  });
  it("shows a gap's reason in a member's words", () => {
    expect(shownOf(row({ f: [missing("not_reported")] }), column, terms)).toEqual({ mark: "gap", reason: "Not reported" });
    expect(shownOf(row({ f: [missing("r1")], p: [missing("r2")] }), column, terms)?.reason).toBe("R1");
  });
  it("shows a number or text as printed", () => {
    expect(shownOf(row({ f: [value(Value_Kind.Quantity, { quantity: { asPrinted: "33.3%", scale: "", value: "33.3" } as never })] }), column, terms)?.text).toBe("33.3%");
    expect(shownOf(row({ f: [value(Value_Kind.Text, { text: "t" })] }), column, terms)).toEqual({ mark: "text", text: "t" });
  });
});

describe("rowsOfEntity", () => {
  const result = (paperId: string, rows: Row[]) => ({ paperId, rows }) as Result;
  const results = [result("p1", [row({}, "e", "a"), row({}, "x", "b")]), result("p2", [row({}, "e", "c")]), result("p3", [row({}, "e", "d")])];
  it("takes the entity's rows of the shown papers, in result then row order", () => {
    expect(rowsOfEntity(results, new Set(["p3", "p1"]), "e").map((r) => r.key)).toEqual(["a", "d"]);
  });
});
