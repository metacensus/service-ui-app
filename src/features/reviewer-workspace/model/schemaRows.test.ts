import { describe, expect, it } from "vitest";

import type { Column, ColumnKind } from "./schemaColumns";
import { headsOf, trackOf } from "./schemaRows";

const column = (field: string, kind: ColumnKind = "text", table = "sample"): Column => ({ table, field, name: field, kind, printed: undefined, filled: true });

describe("headsOf", () => {
  it("drops the table's own leading name, and keeps another table's", () => {
    expect(headsOf([column("sample.batch"), column("note"), column("site.batch")])).toEqual(["batch", "note", "site.batch"]);
  });
  it("spaces each head's underscores as Mapping does, a kept whole name included", () => {
    expect(headsOf([column("sample_id"), column("sample.batch_no"), column("batch_no")])).toEqual(["sample id", "sample.batch no", "batch no"]);
  });
  it("keeps both of a pair that would read alike", () => {
    expect(headsOf([column("sample.code"), column("code"), column("note")])).toEqual(["sample.code", "code", "note"]);
  });
  it("keeps a stripped name that would meet another field's whole name", () => {
    expect(headsOf([column("sample.sample.x"), column("sample.x")])).toEqual(["sample.sample.x", "x"]);
  });
  it("strips each column's own table's name, and keeps two tables' alike heads both stripped", () => {
    expect(headsOf([column("sample.name"), column("plot.name", "text", "plot"), column("site.name", "text", "site"), column("site.batch", "text", "plot")])).toEqual(["name", "name", "name", "site.batch"]);
  });
});

describe("trackOf", () => {
  it("widens by level, less for a key or number column", () => {
    expect([0, 1, 2].map((level) => trackOf(column("n", "number"), "n", level as 0 | 1 | 2))).toEqual([
      "max(2rem, calc(1ch + 1rem + 2.25rem + 2rem))",
      "max(6rem, calc(1ch + 1rem + 2.25rem + 2rem))",
      "max(8rem, calc(1ch + 1rem + 2.25rem + 2rem))",
    ]);
    expect(trackOf(column("k", "key"), "k", 2)).toBe("max(8rem, calc(1ch + 1rem + 2.25rem + 2rem))");
    expect(trackOf(column("t"), "t", 1)).toBe("max(10rem, calc(1ch + 1rem + 2.25rem + 2rem))");
    expect(trackOf(column("t", "term"), "t", 2)).toBe("max(20rem, calc(1ch + 1rem + 2.25rem + 2rem))");
  });
  it("is as wide as its head, up to the cap, its slot and its pin", () => {
    expect(trackOf(column("t"), "seven c", 0)).toBe("max(2rem, calc(7ch + 1rem + 2.25rem + 2rem))");
    expect(trackOf(column("t"), "x".repeat(40), 0)).toBe("max(2rem, calc(24ch + 1rem + 2.25rem + 2rem))");
  });
});
