import { Value_Kind, type Result, type Value } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { describe, expect, it } from "vitest";

import { cellKey } from "./fieldNames";
import { columnId, type Column, type ColumnKind } from "./schemaColumns";
import { rowsOfEntity } from "./schemaMarks";
import { choicesOf, dropColumns, linesOf, nameOf, PAPER, readTable, type Filter, type Line, type Tools } from "./schemaTable";

type Row = Result["rows"][number];

const value = (kind: Value_Kind, rest: Partial<Value> = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...rest }) as Value;
const text = (t: string) => value(Value_Kind.Text, { text: t });
const number = (n: string) => value(Value_Kind.Number, { number: n });
const term = (id: string, printed = "") => value(Value_Kind.Term, { term: { vocabulary: "v", id, printed } });
const missing = (reason: string) => value(Value_Kind.Missing, { missing: reason });
const quantity = (asPrinted: string, scale: string, decimal: string, lower?: string) =>
  value(Value_Kind.Quantity, { quantity: { asPrinted, scale, value: decimal, ...(lower && { lower: { asPrinted: lower, value: lower }, upper: { asPrinted: "9", value: "9" } }) } });
const row = (cells: Record<string, Value[]>, entity = "e", key = "k", parentKey = ""): Row => ({ entity, key, parentKey, cells: Object.entries(cells).map(([field, values]) => ({ field, values })) }) as Row;
const column = (field: string, kind: ColumnKind = "text", printed?: string, table = "e"): Column => ({ table, field, name: field, kind, printed, filled: true });

const columns = [column("label", "term", "label_printed"), column("amount", "number"), column("one", "number"), column("two", "number"), column("note")];
const terms = runTerms({
  vocabularies: [
    {
      name: "v",
      entries: [
        { id: "a", label: "Pale" },
        { id: "b", label: "Deep" },
      ],
      retired: [],
    },
  ],
});
const papers = [
  { id: "p2", name: "2019 Lindqvist" },
  { id: "p1", name: "2021 Okafor" },
];
// Row 0 holds two read values; row 1 waits for one; row 2 is printed and not read; row 3 is a gap; row 4 is empty; row 5 holds a value that is not a term.
const rows = (
  [
  { paperId: "p1", row: row({ label: [term("b", "deep one"), term("a", "pale one")], amount: [number("12")], one: [quantity("3%", "percent", "3")], two: [quantity("a 40 mg", "mass", "40")], note: [text("Beta")] }) },
  { paperId: "p1", row: row({ label: [term("", "an unlisted shade")], amount: [number("2")], one: [quantity("1.2-3.4%", "percent", "", "1.2")], two: [quantity("b 3%", "percent", "3")], note: [text("alpha")] }) },
  { paperId: "p2", row: row({ label: [missing("not_reported")], label_printed: [text("the printed shade")], amount: [text("n")], one: [quantity("20%", "percent", "20")], note: [missing("not_applicable")] }) },
  { paperId: "p2", row: row({ label: [missing("not_reported")], amount: [missing("not_reported")] }) },
  { paperId: "p1", row: row({}) },
  { paperId: "p2", row: row({ label: [term("a", "pale one")], amount: [number("12")], note: [text("Beta")] }) },
  { paperId: "p2", row: row({ label: [text("loose")] }) },
  ] as const
).map((entry) => ({ ...entry, up: new Map<string, Row>() }));
const table = readTable(rows, columns, { terms, papers });
const id = (field: string) => cellKey("e", field);
const tools = (rest: Partial<Tools> = {}): Tools => ({ filters: new Map(), ...rest });
const sorted = (field: string, direction: "ascending" | "descending" = "ascending") => linesOf(table, tools({ sort: { column: field === PAPER ? PAPER : id(field), direction } })).lines.map((line) => (line as { row: number }).row);
const only = (filters: [string, Partial<Filter>][]) => new Map(filters.map(([field, filter]) => [field === PAPER ? PAPER : id(field), { marks: [], values: [], ...filter }]));

describe("readTable", () => {
  it("gives a read cell every label, a number or text cell its values, and any other cell none", () => {
    const cells = table.columns.get(id("label"))!.cells;
    expect(cells.map((cell) => [cell.choice, cell.values])).toEqual([
      ["read", ["Deep", "Pale"]],
      ["waiting", []],
      ["printed", []],
      ["gap", []],
      ["empty", []],
      ["read", ["Pale"]],
      ["text", ["loose"]],
    ]);
    expect(table.columns.get(id("amount"))!.cells.map((cell) => cell.values)).toEqual([["12"], ["2"], ["n"], [], [], ["12"], []]);
    expect(table.columns.get(PAPER)!.cells.map((cell) => nameOf(table, PAPER, cell.values[0]))).toEqual(["2021 Okafor", "2021 Okafor", "2019 Lindqvist", "2019 Lindqvist", "2021 Okafor", "2019 Lindqvist", "2019 Lindqvist"]);
  });
  it("keys the paper column by paper id, so papers named alike stay apart", () => {
    const alike = readTable(rows.slice(0, 3), columns, { terms, papers: papers.map((paper) => ({ ...paper, name: "Same" })) });
    expect(choicesOf(alike, PAPER, new Map()).values).toEqual([
      { value: "p2", count: 1 },
      { value: "p1", count: 2 },
    ]);
    expect(linesOf(alike, { filters: new Map([[PAPER, { marks: [], values: ["p2"] }]]) }).shown).toBe(1);
  });
});

describe("linesOf sorts", () => {
  it("numbers as numbers before text, then wordings, gaps and empties", () => {
    expect(sorted("amount")).toEqual([1, 0, 5, 2, 3, 4, 6]);
  });
  it("flips only the order within a rank, ties keeping row order", () => {
    expect(sorted("amount", "descending")).toEqual([2, 0, 5, 1, 3, 4, 6]);
  });
  it("a column of one scale by number, a range by its lower bound, and one of two scales as printed", () => {
    expect(sorted("one").slice(0, 3)).toEqual([1, 0, 2]);
    expect(sorted("two").slice(0, 2)).toEqual([0, 1]);
  });
  it("a read term by its label, not its id or wording, and text by the collator", () => {
    expect(sorted("label")).toEqual([0, 6, 5, 1, 2, 3, 4]);
    expect(sorted("note").slice(0, 3)).toEqual([1, 0, 5]);
  });
  it("the paper column in paper order", () => {
    expect(sorted(PAPER)).toEqual([2, 3, 5, 6, 0, 1, 4]);
  });
});

describe("linesOf groups", () => {
  const heads = (lines: Line[]) => lines.flatMap((line) => ("group" in line ? [[line.group, line.rows]] : []));
  it("by label, in order, with No value last, a row with several labels under each", () => {
    const { lines, shown } = linesOf(table, tools({ groupBy: id("label") }));
    expect(heads(lines)).toEqual([
      ["Deep", 1],
      ["Pale", 2],
      [undefined, 5],
    ]);
    expect(lines.map((line) => ("row" in line ? line.row : "head"))).toEqual(["head", 0, "head", 0, 5, "head", 1, 2, 3, 4, 6]);
    expect(shown).toBe(7);
  });
  it("by paper in paper order, rows within a group in the sort's order", () => {
    const { lines } = linesOf(table, tools({ groupBy: PAPER, sort: { column: id("amount"), direction: "ascending" } }));
    expect(heads(lines)).toEqual([
      ["p2", 4],
      ["p1", 3],
    ]);
    expect(lines.map((line) => ("row" in line ? line.row : "head"))).toEqual(["head", 5, 2, 3, 6, "head", 1, 0, 4]);
  });
});

describe("linesOf filters", () => {
  const left = (filters: Tools["filters"]) => linesOf(table, tools({ filters })).lines.map((line) => (line as { row: number }).row);
  it("passes any choice within a column and every column across", () => {
    expect(left(only([["amount", { values: ["12"], marks: ["gap"] }]]))).toEqual([0, 3, 5]);
    expect(left(only([["amount", { values: ["12"], marks: ["gap"] }], ["note", { values: ["Beta"] }]]))).toEqual([0, 5]);
  });
  it("picks an unmarked cell by Empty", () => {
    expect(left(only([["note", { marks: ["empty"] }]]))).toEqual([3, 4, 6]);
  });
  it("counts a row grouped twice once", () => {
    expect(linesOf(table, tools({ groupBy: id("label"), filters: only([["label", { values: ["Pale"] }]]) })).shown).toBe(2);
  });
});

describe("choicesOf", () => {
  it("offers every row's marks and values, counted over every other filter and not the column's own", () => {
    const filters = only([
      ["note", { values: ["Beta"] }],
      ["label", { values: ["Deep"] }],
    ]);
    expect(choicesOf(table, id("label"), filters)).toEqual({
      marks: [
        { choice: "read", count: 2 },
        { choice: "printed", count: 0 },
        { choice: "waiting", count: 0 },
        { choice: "gap", count: 0 },
        { choice: "text", count: 0 },
        { choice: "empty", count: 0 },
      ],
      values: [
        { value: "Deep", count: 1 },
        { value: "loose", count: 0 },
        { value: "Pale", count: 2 },
      ],
    });
  });
  it("orders values as the column sorts and keeps one the filters leave at 0", () => {
    expect(choicesOf(table, id("amount"), only([["note", { values: ["alpha"] }]])).values).toEqual([
      { value: "2", count: 1 },
      { value: "12", count: 0 },
      { value: "n", count: 0 },
    ]);
  });
  it("gives the paper column values and no marks", () => {
    expect(choicesOf(table, PAPER, new Map())).toEqual({
      marks: [],
      values: [
        { value: "p2", count: 4 },
        { value: "p1", count: 3 },
      ],
    });
  });
});

describe("parent tables' columns", () => {
  // site → plot → sample; sample "c" names no plot, and plot "pl2" no site.
  const results = [
    {
      paperId: "p1",
      rows: [
        row({ name: [text("North")] }, "site", "s1"),
        row({ name: [text("South")] }, "site", "s2"),
        row({ cover: [term("a")] }, "plot", "pl1", "s1"),
        row({ cover: [term("b")] }, "plot", "pl2", "gone"),
        row({ cover: [term("b")] }, "plot", "pl3", "s2"),
        row({ amount: [number("1")] }, "sample", "a", "pl1"),
        row({ amount: [number("2")] }, "sample", "b", "pl3"),
        row({ amount: [number("3")] }, "sample", "c", "nowhere"),
        row({ amount: [number("4")] }, "sample", "d", "pl2"),
        row({ amount: [number("5")] }, "sample", "e", "pl1"),
      ],
    },
  ] as unknown as Result[];
  const joinedRows = rowsOfEntity(results, new Set(["p1"]), "sample", ["plot", "site"]);
  const amount = column("amount", "number", undefined, "sample");
  const cover = column("cover", "term", undefined, "plot");
  const site = column("name", "text", undefined, "site");
  const joined = readTable(joinedRows, [amount, cover, site], { terms, papers });
  const keys = (lines: Line[]) => lines.map((line) => ("row" in line ? joinedRows[line.row].row.key : `[${line.group ?? "No value"}]`));

  it("reads a sample row's ancestor cells from its own chain, and a missing parent's as empty", () => {
    expect(joined.columns.get(columnId(cover))!.cells.map((cell) => cell.values)).toEqual([["Pale"], ["Deep"], [], ["Deep"], ["Pale"]]);
    expect(joined.columns.get(columnId(site))!.cells.map((cell) => cell.choice)).toEqual(["text", "text", "empty", "empty", "text"]);
  });
  it("sorts sample rows by a site column, an empty cell last", () => {
    expect(keys(linesOf(joined, tools({ sort: { column: columnId(site), direction: "descending" } })).lines)).toEqual(["b", "a", "e", "c", "d"]);
  });
  it("groups sample rows under a plot's labels", () => {
    expect(keys(linesOf(joined, tools({ groupBy: columnId(cover) })).lines)).toEqual(["[Deep]", "b", "d", "[Pale]", "a", "e", "[No value]", "c"]);
  });
  it("narrows sample rows by a site value, a parent's value counting once per row under it", () => {
    const filters = new Map([[columnId(site), { marks: [], values: ["North"] }]]);
    expect(keys(linesOf(joined, tools({ filters })).lines)).toEqual(["a", "e"]);
    expect(choicesOf(joined, columnId(site), new Map()).values).toEqual([
      { value: "North", count: 2 },
      { value: "South", count: 1 },
    ]);
  });
});

describe("dropColumns", () => {
  const filter = { marks: [], values: ["x"] };
  const all: Tools = { sort: { column: "plot", direction: "ascending" }, groupBy: "site", filters: new Map([["own", filter], ["plot", filter], ["site", filter]]) };
  it("drops the given columns' filters, sort and grouping, keeps the rest, and counts what it removed", () => {
    const { tools: kept, removed } = dropColumns(all, new Set(["plot", "site"]));
    expect(kept).toEqual({ sort: undefined, groupBy: undefined, filters: new Map([["own", filter]]) });
    expect(removed).toEqual({ filters: 2, sort: true, groupBy: true });
  });
  it("keeps a sort and a grouping on other columns", () => {
    const { tools: kept, removed } = dropColumns(all, new Set(["own"]));
    expect(kept.sort).toEqual(all.sort);
    expect(kept.groupBy).toBe("site");
    expect(removed).toEqual({ filters: 1, sort: false, groupBy: false });
  });
});
