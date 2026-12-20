import { ResultEvidence_Kind, Value_Kind, type Result, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import type { Provenance } from "../model/valueRules";
import { rowsOf } from "./api";

const number = (n: string) => ({ kind: Value_Kind.Number, text: "", number: n, flag: false, missing: "" });

const evidence = [
  { key: "e1", kind: ResultEvidence_Kind.Quote, ref: "", at: "Results", text: "Twelve of forty." },
  { key: "e2", kind: ResultEvidence_Kind.Quote, ref: "", at: "Methods", text: "Two equal arms." },
];

// The fields served from the release that adds `derivations`; a cell of an older result lacks the key.
const cell = (field: string, evidenceKeys: string[], derivations?: unknown[]) =>
  ({ field, values: [number("24")], evidenceKeys, ...(derivations && { derivations }) }) as unknown as Result["rows"][number]["cells"][number];

const resultOf = (cells: Result["rows"][number]["cells"]): Result => ({
  id: "res",
  topicId: "t",
  runId: "r",
  paperId: "p",
  schemaVersion: "s1",
  evidence,
  rows: [{ entity: "finding", key: "f1", parentKey: "", cells }],
});

const runOf = (modes: Record<string, string>) =>
  ({
    frames: [{ version: "s1", entities: [{ name: "finding", fields: Object.entries(modes).map(([name, mode]) => ({ name, mode })) }] }],
  }) as unknown as Run;

const provenanceOf = (result: Result, run: Run = runOf({})) => rowsOf(result, run)[0]!.provenance.n as Provenance;

describe("rowsOf's rules", () => {
  const rules = [
    { rule: "normalizer_alias", version: "2", evidenceKeys: ["e2"] },
    { rule: "total_from_arms", version: "", evidenceKeys: ["e1", "e2", "e1"] },
    { rule: "trim_label", version: "1", evidenceKeys: [] },
  ];

  it("holds a cell's rules in the order given, each with its passages once", () => {
    const { rules: held } = provenanceOf(resultOf([cell("n", [], rules)]));
    expect(held!.map((r) => [r.rule, r.version, r.passages.map((p) => p.location)])).toEqual([
      ["normalizer_alias", "2", ["Methods"]],
      ["total_from_arms", "", ["Results", "Methods"]],
      ["trim_label", "1", []],
    ]);
  });

  it("leaves a rule's passages out of the value's sources, which stay the cell's own evidence", () => {
    const provenance = provenanceOf(resultOf([cell("n", ["e1"], rules)]));
    expect(provenance.sources.map((s) => s.location)).toEqual(["Results"]);
    expect(provenance.type).toBe("paper");
  });

  it("holds no rule for a cell of a result served without the field, or with it empty", () => {
    expect(provenanceOf(resultOf([cell("n", ["e1"])])).rules).toEqual([]);
    expect(provenanceOf(resultOf([cell("n", ["e1"], [])])).rules).toEqual([]);
  });

  it("leaves out a passage the result does not hold", () => {
    const { rules: held } = provenanceOf(resultOf([cell("n", [], [{ rule: "r", version: "", evidenceKeys: ["nowhere", "e1"] }])]));
    expect(held![0]!.passages.map((p) => p.location)).toEqual(["Results"]);
  });

  it("says a field is stated only from the run's frame, and nothing where the frame lacks it", () => {
    const result = resultOf([cell("n", ["e1"], rules)]);
    expect(provenanceOf(result, runOf({ n: "stated" })).stated).toBe(true);
    expect(provenanceOf(result, runOf({ n: "computed" })).stated).toBe(false);
    expect(provenanceOf(result, runOf({ other: "stated" })).stated).toBeUndefined();
    expect(provenanceOf(result).stated).toBeUndefined();
  });
});
