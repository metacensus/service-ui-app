import {
  Provenance_Act,
  ResultEvidence_Kind,
  Value_Kind,
  type Judgment,
  type Result,
  type ReviewItem,
  type ReviewSet,
  type Run,
  type Value,
} from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { runEntities } from "@/features/extraction";
import { agreement, effects, latestFinished, numberOf, numericFields, settled } from "./findings";

const run = (id: string, recorded: string) => ({ id, recorded }) as Run;
const set = (paperId: string, reviewItems: ReviewItem[] = []) => ({ paperId, reviewItems }) as ReviewSet;
const number = (n: string): Value => ({ kind: Value_Kind.Number, number: n }) as Value;
const range = (lower: string, upper: string): Value =>
  ({ kind: Value_Kind.Quantity, quantity: { asPrinted: "", scale: "", value: "", lower: { asPrinted: "", value: lower }, upper: { asPrinted: "", value: upper } } }) as Value;
const item = (key: string, kind: string, ...covers: [string, string][]) =>
  ({ key, kind, covers: covers.map(([rowKey, field]) => ({ rowKey, field })) }) as ReviewItem;
const judged = (itemKey: string, act: Provenance_Act, recorded: string, corrected: Value[] = []) =>
  ({ itemKey, recorded, acts: [{ act }], corrected }) as Judgment;

describe("latestFinished", () => {
  it("is the latest recorded run that holds its run-wide review set, read newest first", async () => {
    const read: string[] = [];
    const sets: Record<string, ReviewSet[]> = {
      old: [set("p1"), set("")],
      mid: [set("p1"), set("")],
      new: [set("p1")],
    };
    const found = await latestFinished([run("old", "2026-01-01T00:00:00Z"), run("new", "2026-03-01T00:00:00Z"), run("mid", "2026-02-01T00:00:00Z")], async (id) => {
      read.push(id);
      return sets[id]!;
    });
    expect(found?.run.id).toBe("mid");
    expect(read).toEqual(["new", "mid"]);
  });

  it("is null when no run is finished", async () => {
    expect(await latestFinished([run("r", "2026-01-01T00:00:00Z")], async () => [set("p1")])).toBeNull();
  });
});

describe("settled", () => {
  const values = [number("1.5")];

  it("keeps a value no conflict covers", () => {
    expect(settled(agreement([set("p1", [item("v", "value", ["r1", "or"])])], []), "r1", "or", values)).toEqual(values);
  });

  it("withholds a value an unjudged conflict covers", () => {
    expect(settled(agreement([set("", [item("c", "conflict", ["r1", "or"])])], []), "r1", "or", values)).toBe("unsettled");
  });

  it("goes by the latest judgment on a conflict: confirmed keeps it, rejected withdraws it", () => {
    const sets = [set("", [item("c", "conflict", ["r1", "or"])])];
    const confirmed = judged("c", Provenance_Act.Confirmed, "2026-01-02T00:00:00Z");
    const rejected = judged("c", Provenance_Act.Rejected, "2026-01-01T00:00:00Z");
    expect(settled(agreement(sets, [rejected, confirmed]), "r1", "or", values)).toEqual(values);
    expect(settled(agreement(sets, [confirmed, { ...rejected, recorded: "2026-01-03T00:00:00Z" }]), "r1", "or", values)).toBe("rejected");
  });

  it("uses a corrected value", () => {
    const sets = [set("p1", [item("v", "value", ["r1", "or"])])];
    expect(settled(agreement(sets, [judged("v", Provenance_Act.Corrected, "2026-01-01T00:00:00Z", [number("2")])]), "r1", "or", values)).toEqual([number("2")]);
  });
});

describe("numberOf", () => {
  it("reads a number, a quantity's value, and a printed range's ends as bounds", () => {
    expect(numberOf(number("0.8"))).toBe(0.8);
    expect(numberOf({ kind: Value_Kind.Quantity, quantity: { value: "3" } } as Value)).toBe(3);
    expect(numberOf(range("0.5", "1.2"), "lower")).toBe(0.5);
    expect(numberOf(range("0.5", "1.2"), "upper")).toBe(1.2);
    expect(numberOf(range("0.5", "1.2"))).toBeUndefined();
    expect(numberOf({ kind: Value_Kind.Missing, missing: "not_reported" } as Value)).toBeUndefined();
  });
});

describe("numericFields", () => {
  it("lists the entity's number, integer and quantity fields", () => {
    const entities = [
      { name: "arm", parent: "", key: [], fields: [
        { name: "label", type: "string" },
        { name: "or", type: "number" },
        { name: "ci", type: "quantity" },
        { name: "n", type: "integer" },
      ] },
    ] as unknown as Parameters<typeof numericFields>[0];
    expect(numericFields(entities, "arm")).toEqual(["or", "ci", "n"]);
    expect(numericFields(entities, "other")).toEqual([]);
  });
});

describe("effects", () => {
  const fields = { entity: "arm", estimate: "or", lower: "ci", upper: "ci" };
  const result = (paperId: string, rows: Result["rows"]) => ({ paperId, rows, evidence: [] }) as unknown as Result;
  const row = (key: string, cells: [string, Value[]][], entity = "arm") => ({
    entity,
    key,
    parentKey: "",
    cells: cells.map(([field, values]) => ({ field, values, evidenceKeys: [], derivations: [] })),
  });

  it("draws agreed effects and says why each other paper or row is left out", () => {
    const papers: Parameters<typeof effects>[0] = [
      { paperId: "p1", name: "Alpha", result: result("p1", [row("a", [["or", [number("1.4")]], ["ci", [range("1.1", "1.8")]]])]) },
      { paperId: "p2", name: "Beta", result: result("p2", [row("b", [["n", [number("40")]]], "study")]) },
      { paperId: "p3", name: "Gamma", result: undefined },
      {
        paperId: "p4",
        name: "Delta",
        result: result("p4", [
          row("d1", [["or", [number("0.9")]]]),
          row("d2", [["or", [number("0.7")]], ["ci", [range("0.5", "0.9")]]]),
        ]),
      },
      { paperId: "p5", name: "Epsilon", result: undefined, unread: "failed" },
      { paperId: "p6", name: "Zeta", result: undefined, unread: "unreadable" },
      { paperId: "p7", name: "Eta", result: result("p7", [row("e", [["or", [number("2")]], ["ci", [range("1", "3")]]])]) },
    ];
    const agreed = agreement(
      [set("", [item("c", "conflict", ["d2", "or"])]), set("p7", [item("v", "value", ["e", "ci"])])],
      [judged("v", Provenance_Act.Rejected, "2026-01-01T00:00:00Z")],
    );
    expect(effects(papers, fields, agreed, [])).toEqual({
      rows: [{ key: "a", label: "Alpha", estimate: 1.4, low: 1.1, high: 1.8 }],
      leftOut: [
        { key: "p2", label: "Beta", reason: "no-row" },
        { key: "p3", label: "Gamma", reason: "no-row" },
        { key: "d1", label: "Delta, row 1", reason: "missing", field: "ci" },
        { key: "d2", label: "Delta, row 2", reason: "unsettled", field: "or" },
        { key: "p5", label: "Epsilon", reason: "failed" },
        { key: "p6", label: "Zeta", reason: "unreadable" },
        { key: "e", label: "Eta", reason: "rejected", field: "ci" },
      ],
    });
  });

  it("tells several rows of a paper apart by the entity's key fields", () => {
    const papers = [
      {
        paperId: "p1",
        name: "Alpha",
        result: result("p1", [
          row("a1", [["arm", [{ kind: Value_Kind.Text, text: "low dose" } as Value]], ["or", [number("1.2")]]]),
          row("a2", [["arm", [{ kind: Value_Kind.Text, text: "high dose" } as Value]], ["or", [number("1.6")]]]),
        ]),
      },
    ];
    const labels = (keys: string[]) =>
      effects(papers, { ...fields, lower: "or", upper: "or" }, agreement([], []), keys).rows.map((r) => r.label);
    expect(labels(["arm"])).toEqual(["Alpha, low dose", "Alpha, high dose"]);
    expect(labels([])).toEqual(["Alpha, row 1", "Alpha, row 2"]);
  });
});

describe("a run's numeric fields", () => {
  it("resolve a field only an earlier frame holds", () => {
    const frame = (sha256: string, field: string) => ({ version: sha256, sha256, entities: [{ name: "arm", parent: "", key: [], fields: [{ name: field, type: "number" }] }] });
    const found = { frames: [frame("a", "or"), frame("b", "ci")] } as unknown as Run;
    expect(numericFields(runEntities(found), "arm")).toEqual(["or", "ci"]);
  });
});
