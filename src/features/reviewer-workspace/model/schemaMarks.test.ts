import { Value_Kind, type Result, type Value } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import type { SchemaGroup } from "../types";
import type { Column } from "./schemaColumns";
import { labelsOf, markOf, rowFor, rowsOfEntity, shownOf } from "./schemaMarks";

type Row = Result["rows"][number];

const value = (kind: Value_Kind, rest: Partial<Value> = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...rest }) as Value;
const term = (id: string, printed = "") => value(Value_Kind.Term, { term: { vocabulary: "v", id, printed } });
const missing = (reason: string) => value(Value_Kind.Missing, { missing: reason });
const row = (cells: Record<string, Value[]>, entity = "e", key = "k", parentKey = ""): Row =>
  ({ entity, key, parentKey, cells: Object.entries(cells).map(([field, values]) => ({ field, values })) }) as Row;

const column: Column = { table: "e", field: "f", name: "f", printed: "p", filled: true, kind: "text" };
const plainColumn: Column = { table: "e", field: "f", name: "f", printed: undefined, filled: true, kind: "text" };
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

  // A three-level chain, site → plot → sample, with photo a sibling of sample under plot and measure a child of sample.
  const chain = [
    result("p1", [
      row({}, "site", "s1"),
      row({}, "plot", "pl1", "s1"),
      row({}, "plot", "pl2", "s1"),
      row({}, "plot", "pl3", "gone"),
      row({}, "photo", "ph1", "pl1"),
      row({}, "sample", "a", "pl1"),
      row({}, "sample", "b", "pl2"),
      row({}, "sample", "c", "ph1"),
      row({}, "sample", "d", "nowhere"),
      row({}, "sample", "e", "pl3"),
      row({}, "measure", "m1", "a"),
    ]),
    result("p2", [row({}, "site", "s2"), row({}, "plot", "pl1", "s2"), row({}, "sample", "f", "pl1")]),
  ];
  const joined = rowsOfEntity(chain, new Set(["p1", "p2"]), "sample", ["plot", "site"]);
  const ups = Object.fromEntries(joined.map((entry) => [entry.row.key, Object.fromEntries([...entry.up].map(([table, up]) => [table, up.key]))]));

  it("joins each row up its own chain, its own result's plot and site and never another's", () => {
    expect(ups.a).toEqual({ plot: "pl1", site: "s1" });
    expect(ups.b).toEqual({ plot: "pl2", site: "s1" });
    expect(ups.f).toEqual({ plot: "pl1", site: "s2" });
  });
  it("joins no sibling's or child's row, even under a parent_key that names one", () => {
    const joinedEntities = joined.flatMap((entry) => [...entry.up.values()].map((up) => up.entity));
    expect(joinedEntities).not.toContain("photo");
    expect(joinedEntities).not.toContain("measure");
    expect(ups.c).toEqual({});
  });
  it("keeps a row whose parent is missing, joined to nothing, and stops a chain where its next row is missing", () => {
    expect(joined.map((entry) => entry.row.key)).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(ups.d).toEqual({});
    expect(ups.e).toEqual({ plot: "pl3" });
  });
  it("joins nothing with no ancestors", () => {
    const own = rowsOfEntity(chain, new Set(["p1", "p2"]), "sample");
    expect(own.map((entry) => [entry.row.key, entry.up.size])).toEqual(joined.map((entry) => [entry.row.key, 0]));
  });
  it("reads a column's row: its own table's from the row, an ancestor's from up, none where it did not join", () => {
    const of = (table: string) => ({ ...plainColumn, table });
    const [a, , , d] = joined;
    expect(rowFor(a, of("sample"))?.key).toBe("a");
    expect(rowFor(a, of("site"))?.key).toBe("s1");
    expect(rowFor(d, of("plot"))).toBeUndefined();
  });
});
