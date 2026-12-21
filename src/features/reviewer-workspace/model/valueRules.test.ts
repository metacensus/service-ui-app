import { ResultEvidence_Kind, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import type { ProvSource, Row } from "../types";
import { isStated, ruleGroupsFor, passageFrom, rulesOf, sameSource, type ValueRule } from "./valueRules";

const passage = (quote: string): ProvSource => ({ quote, location: "Results" });

describe("rulesOf", () => {
  it("keeps the rules' order and version as given, an empty one included", () => {
    const cell = {
      evidenceKeys: [],
      derivations: [
        { rule: "b_rule", version: "", fields: [], evidenceKeys: [] },
        { rule: "a_rule", version: "3", fields: ["n"], evidenceKeys: ["k"] },
      ],
    };
    expect(rulesOf(cell, (k) => passage(k)).map((r) => [r.rule, r.version, r.passages.length])).toEqual([
      ["b_rule", "", 0],
      ["a_rule", "3", 1],
    ]);
    expect(rulesOf(cell, (k) => passage(k)).map((r) => r.fields)).toEqual([[], ["n"]]);
  });

  it("is empty for a cell naming no rule, or without the field", () => {
    expect(rulesOf({ derivations: [] }, passage.bind(null))).toEqual([]);
    expect(rulesOf({}, passage.bind(null))).toEqual([]);
  });
});

describe("isStated", () => {
  const run = {
    frames: [{ version: "s1", entities: [{ name: "a", fields: [{ name: "f", mode: "stated" }] }, { name: "b", fields: [{ name: "f", mode: "read" }] }] }],
  } as unknown as Run;

  it("reads the mode of the field of that entity, in the frame of the result's version", () => {
    expect(isStated(run, "s1", "a", "f")).toBe(true);
    expect(isStated(run, "s1", "b", "f")).toBe(false);
  });

  it("is unknown where the run, version, entity or field is not there", () => {
    expect(isStated(undefined, "s1", "a", "f")).toBeUndefined();
    expect(isStated(run, "s2", "a", "f")).toBeUndefined();
    expect(isStated(run, "s1", "c", "f")).toBeUndefined();
    expect(isStated(run, "s1", "a", "g")).toBeUndefined();
  });
});

describe("sameSource", () => {
  it("compares place, page and words", () => {
    expect(sameSource(passage("a"), passage("a"))).toBe(true);
    expect(sameSource(passage("a"), passage("b"))).toBe(false);
    expect(sameSource(null, passage("a"))).toBe(false);
  });

  it("compares by evidence key where both have one, so two with the same place and words stay two", () => {
    expect(sameSource({ ...passage("a"), key: "e1" }, { ...passage("a"), key: "e2" })).toBe(false);
    expect(sameSource({ ...passage("a"), key: "e1" }, { ...passage("b"), key: "e1" })).toBe(true);
    expect(sameSource({ ...passage("a"), key: "e1" }, passage("a"))).toBe(true);
  });
});

describe("ruleGroupsFor", () => {
  const step = (rule: string, ...quotes: string[]): ValueRule => ({ rule, version: "1", fields: [], passages: quotes.map(passage) });
  const row = (row_index: number, rules?: ValueRule[]) =>
    ({ row_index, provenance: { f: { type: "derived", sources: [], rules } } }) as unknown as Row;

  it("groups findings with the same rules and passages, the largest first, and counts those with none apart", () => {
    const { groups, withoutRules } = ruleGroupsFor(
      [row(0, [step("a", "x")]), row(1, [step("b")]), row(2, [step("a", "x")]), row(3, []), row(4)],
      "f",
    );
    expect(groups.map((g) => [g.rowIndexes, g.rules.map((r) => r.rule)])).toEqual([
      [[0, 2], ["a"]],
      [[1], ["b"]],
    ]);
    expect(withoutRules).toEqual([3, 4]);
  });

  it("tells findings apart by a passage's evidence key as well as its words", () => {
    const keyed = (key: string): ValueRule => ({ rule: "a", version: "1", fields: [], passages: [{ ...passage("x"), key }] });
    expect(ruleGroupsFor([row(0, [keyed("e1")]), row(1, [keyed("e2")])], "f").groups).toHaveLength(2);
  });

  it("tells findings apart by a rule's passage and by the order of rules", () => {
    expect(ruleGroupsFor([row(0, [step("a", "x")]), row(1, [step("a", "y")])], "f").groups).toHaveLength(2);
    expect(ruleGroupsFor([row(0, [step("a"), step("b")]), row(1, [step("b"), step("a")])], "f").groups).toHaveLength(2);
  });
});

describe("passageFrom", () => {
  const evidence = (kind: ResultEvidence_Kind, ref: string, at: string, text: string) => ({ key: "e1", kind, ref, at, text });

  it("keeps the evidence's kind, ref and section, with its place read together and no page", () => {
    const table = passageFrom(evidence(ResultEvidence_Kind.Table, "2", "Results", ""));
    expect(table).toEqual({ key: "e1", kind: ResultEvidence_Kind.Table, ref: "2", at: "Results", quote: "", location: "Table 2, Results" });
    expect(table).not.toHaveProperty("page");
  });

  it("reads a quote as its text and its section", () => {
    expect(passageFrom(evidence(ResultEvidence_Kind.Quote, "", "Methods", "Two arms."))).toMatchObject({ quote: "Two arms.", location: "Methods" });
  });
});
