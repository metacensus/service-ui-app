import { Value_Kind, type Result, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { runTerms } from "@metacensus/library-ui";
import { bandOf as bandIn, countsOf } from "./band";

const bandOf = (run: Run, result: Result) => bandIn(run, result, runTerms({}));

type Entity = { name: string; parent: string; key: string[]; fields: string[] };

const frame = (version: string, ...entities: Entity[]) => ({
  version,
  sha256: version,
  entities: entities.map((e) => ({ ...e, fields: e.fields.map((name) => ({ name, type: "string" })) })),
});
const runOf = (...frames: ReturnType<typeof frame>[]) => ({ frames }) as unknown as Run;

const text = (text: string) => ({ kind: Value_Kind.Text, text });
const cell = (field: string, ...values: ReturnType<typeof text>[]) => ({ field, values, evidenceKeys: [] });
const row = (entity: string, key: string, parentKey: string, ...cells: ReturnType<typeof cell>[]) => ({ entity, key, parentKey, cells });
const resultOf = (schemaVersion: string, ...rows: ReturnType<typeof row>[]) => ({ schemaVersion, rows }) as unknown as Result;

const crate: Entity = { name: "crate", parent: "", key: ["tag"], fields: ["tag", "count", "span", "f1", "f2", "f3", "f4", "f5"] };
const jar: Entity = { name: "jar", parent: "crate", key: [], fields: ["shade", "weight"] };
const bin: Entity = { name: "bin", parent: "", key: [], fields: ["label"] };
const pebble: Entity = { name: "pebble", parent: "bin", key: [], fields: ["size"] };
const v1 = frame("v1", crate, jar, bin, pebble);

const result = resultOf(
  "v1",
  row("crate", "c1", "", cell("tag", text("A")), cell("count", text("4"))),
  row("jar", "j1", "c1", cell("shade", text("pale")), cell("weight", text("12"))),
  row("bin", "b1", "", cell("label", text("x"))),
  row("bin", "b2", "", cell("label", text("y"))),
  row("pebble", "p1", "b2", cell("size", text("s"))),
  row("pebble", "p2", "gone", cell("size", text("t"))),
);

describe("bandOf", () => {
  it("makes a table of each entity with rows, in frame order, with its depth and fields", () => {
    const { tables, stray } = bandOf(runOf(v1), result);
    expect(stray).toBe(0);
    expect(tables.map((t) => [t.entity, t.depth, t.fields.length])).toEqual([
      ["crate", 0, 8],
      ["jar", 1, 2],
      ["bin", 0, 1],
      ["pebble", 1, 1],
    ]);
  });

  it("names a child row's parent by its key fields, by its position when it has none, else as not found", () => {
    const { tables } = bandOf(runOf(v1), result);
    expect(tables[1]!.rows[0]!.within).toBe("A");
    expect(tables[3]!.rows.map((r) => r.within)).toEqual(["2", "parent not found"]);
    expect(tables[0]!.rows[0]!.within).toBeUndefined();
  });

  it("numbers a table that has children and no key fields", () => {
    expect(bandOf(runOf(v1), result).tables.map((t) => t.numbered)).toEqual([false, false, true, false]);
  });

  it("hides the fields no row fills, and leaves out an entity with no rows", () => {
    const { tables } = bandOf(runOf(v1), resultOf("v1", row("crate", "c1", "", cell("tag", text("A")), cell("span"))));
    expect(tables.map((t) => t.entity)).toEqual(["crate"]);
    expect(tables[0]!.empty).toEqual(["count", "span", "f1", "f2", "f3", "f4", "f5"]);
  });

  it("counts a row of an entity the frame does not hold as stray", () => {
    const { tables, stray } = bandOf(runOf(v1), resultOf("v1", row("crate", "c1", ""), row("sack", "s1", "")));
    expect(stray).toBe(1);
    expect(tables.map((t) => t.entity)).toEqual(["crate"]);
  });

  it("makes every row stray when the result's schema version names no frame", () => {
    expect(bandOf(runOf(v1), resultOf("v9", row("crate", "c1", "")))).toEqual({ tables: [], stray: 1 });
  });

  it("reads a result by its own frame, not the run's latest", () => {
    const v2 = frame("v2", { ...crate, fields: ["tag", "other"] });
    const { tables } = bandOf(runOf(v1, v2), resultOf("v1", row("crate", "c1", "")));
    expect(tables[0]!.fields).toHaveLength(8);
  });

  it("is the same structure under any renaming of entities and fields", () => {
    const rename = (name: string) => `${[...name].reverse().join("")}_${name.length * 7}`;
    const renamed = runOf(
      frame("v1", ...[crate, jar, bin, pebble].map((e) => ({ name: rename(e.name), parent: e.parent && rename(e.parent), key: e.key.map(rename), fields: e.fields.map(rename) }))),
    );
    const moved = resultOf(
      "v1",
      ...result.rows.map((r) =>
        row(rename(r.entity), r.key, r.parentKey, ...r.cells.map((c) => cell(rename(c.field), ...(c.values as unknown as ReturnType<typeof text>[])))),
      ),
    );
    const shape = (b: ReturnType<typeof bandOf>, map: (s: string) => string) => ({
      stray: b.stray,
      tables: b.tables.map((t) => ({ ...t, entity: map(t.entity), fields: t.fields.map(map), empty: t.empty.map(map), rows: t.rows.map((r) => ({ ...r, row: { ...r.row, entity: map(r.row.entity), cells: r.row.cells.map((c) => ({ ...c, field: map(c.field) })) } })) })),
    });
    expect(shape(bandOf(renamed, moved), (s) => s)).toEqual(shape(bandOf(runOf(v1), result), rename));
  });
});

describe("countsOf", () => {
  it("counts the rows, and the cells holding a value other than Missing, a list cell once", () => {
    const missing = { kind: Value_Kind.Missing, missing: "not_reported" } as never;
    const r = resultOf(
      "v1",
      row("crate", "c1", "", cell("tag", text("A"), text("B"), text("C")), cell("count", missing), cell("span")),
      row("crate", "c2", "", cell("tag", text("D"))),
    );
    expect(countsOf(r)).toEqual({ rows: 2, values: 2 });
  });
});
