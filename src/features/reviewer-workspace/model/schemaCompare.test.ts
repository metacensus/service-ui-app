import { describe, expect, it } from "vitest";

import type { Column } from "./schemaColumns";
import { compareLines } from "./schemaCompare";
import type { CellShown } from "./schemaMarks";

const column = (field: string): Column => ({ table: "sample", field, name: field, kind: "text", printed: undefined, filled: true });
const columns = [column("label"), column("unfilled"), column("note")];
// A stand-in row: its cells by field.
type Stand = Record<string, CellShown | undefined>;
const shownAt = (row: Stand, at: Column) => row[at.field];

const read = (wording: string): CellShown => ({ mark: "read", label: "Pale shade", wording });
const gap = (reason: string): CellShown => ({ mark: "gap", reason });

describe("compareLines", () => {
  it("makes a line per column some row fills, in column order, and leaves out a column no row fills", () => {
    const lines = compareLines([{ note: gap("a") }, { label: read("pale one") }], columns, shownAt);
    expect(lines.map((line) => line.column.field)).toEqual(["label", "note"]);
  });
  it("finds nothing different with one row", () => {
    expect(compareLines([{ label: read("pale one"), note: gap("a") }], columns, shownAt).map((line) => line.differs)).toEqual([false, false]);
  });
  it("finds one label in two wordings different", () => {
    expect(compareLines([{ label: read("pale one") }, { label: read("pale") }], columns, shownAt)[0].differs).toBe(true);
  });
  it("finds an empty cell beside a filled one different", () => {
    expect(compareLines([{ note: gap("a") }, {}], columns, shownAt)[0].differs).toBe(true);
  });
  it("finds two gaps with different reasons different, and two with one reason alike", () => {
    expect(compareLines([{ note: gap("a") }, { note: gap("b") }], columns, shownAt)[0].differs).toBe(true);
    expect(compareLines([{ note: gap("a") }, { note: gap("a") }, { note: gap("a") }], columns, shownAt)[0].differs).toBe(false);
  });
  it("reaches every cell through the reader it is given", () => {
    const rows: Stand[] = [{ label: read("x"), note: gap("a") }, { label: read("y") }];
    const [label, note] = compareLines(rows, columns, shownAt);
    expect(label.cells).toEqual([read("x"), read("y")]);
    expect(note.cells).toEqual([gap("a"), undefined]);
  });
});
