import { describe, expect, it } from "vitest";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import type { Row, RowLevel } from "@/features/reviewer-workspace/types";
import { buildFindingsTree, identityOf, levelLabel, usesFieldMap } from "./shape";

const batch: RowLevel = { entity: "batch", key: "b1", keyFields: ["label"], fields: ["label", "batch.n"] };
const sample = (key: string, code: string): RowLevel => ({
  entity: "sample",
  key,
  keyFields: ["code"],
  fields: ["code", "sample.n", "reading"],
});

const row = (rowIndex: number, level: RowLevel, fields: Row["fields"]): Row => ({
  row_index: rowIndex,
  identity: {},
  fields: { label: "Lot A", "batch.n": 40, ...fields },
  provenance: {},
  lineage: [batch, level],
});

const rows = [
  row(0, sample("s1", "S-1"), { code: "S-1", "sample.n": 12 }),
  row(1, sample("s2", "S-2"), { code: "S-2", "sample.n": 9 }),
];

describe("usesFieldMap", () => {
  it("applies to a run that holds the topic's identity and result fields", () => {
    const named = { ...rows[0], fields: { entity_id: "x", outcome_id: "y", effect_size: 1 }, lineage: undefined };
    expect(usesFieldMap([named])).toBe(true);
    expect(usesFieldMap(rows)).toBe(false);
  });
});

describe("identityOf", () => {
  it("is the entity's key, else its first field that holds a value", () => {
    expect(identityOf(NO_LABELS, rows[0], sample("s1", "S-1")).map((e) => e.text)).toEqual(["S-1"]);
    const unkeyed = { ...batch, keyFields: [] };
    expect(identityOf(NO_LABELS, rows[0], unkeyed).map((e) => e.text)).toEqual(["Lot A"]);
    expect(levelLabel(NO_LABELS, { ...rows[0], fields: {} }, unkeyed)).toBe("Batch");
  });
});

describe("buildFindingsTree over a run read through its schema", () => {
  const tree = buildFindingsTree(NO_LABELS, rows, "variant_first");

  it("makes a level of each ancestor row, its findings beneath", () => {
    expect(tree.children.map((child) => [child.valueText, child.rows.length])).toEqual([["Lot A", 2]]);
    expect(tree.children[0].findings?.map((finding) => finding.row_index)).toEqual([0, 1]);
  });

  it("lists a finding with no parent at the top", () => {
    const alone: Row = { row_index: 0, identity: {}, fields: { code: "S-9" }, provenance: {}, lineage: [sample("s9", "S-9")] };
    const flat = buildFindingsTree(NO_LABELS, [alone], "variant_first");
    expect(flat.children).toEqual([]);
    expect(flat.findings).toEqual([alone]);
  });
});
