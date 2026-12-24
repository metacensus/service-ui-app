import { describe, expect, it } from "vitest";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import type { Row } from "@/features/reviewer-workspace/types";
import { displayText } from "./groupedFindings";
import { batchLevel, reading, sampleLevel, sampleRow, samples } from "./fixtures";
import { buildFindingsTree, identityOf, levelLabel, nodeAt, sharedFieldsOf } from "./shape";

describe("identityOf", () => {
  it("is the entity's key, else its first field that holds a value", () => {
    expect(identityOf(NO_LABELS, samples[0], sampleLevel("s0")).map((e) => e.text)).toEqual(["S-1"]);
    const unkeyed = { ...batchLevel, keyFields: [] };
    expect(identityOf(NO_LABELS, samples[0], unkeyed).map((e) => e.text)).toEqual(["Lot A"]);
    expect(levelLabel(NO_LABELS, { ...samples[0], fields: {} }, unkeyed)).toBe("Batch");
  });
});

describe("buildFindingsTree", () => {
  const tree = buildFindingsTree(NO_LABELS, samples);

  it("makes a level of each ancestor row, its findings beneath", () => {
    expect(tree.children.map((child) => [child.valueText, child.rows.length])).toEqual([["Lot A", 2]]);
    expect(tree.children[0].findings?.map((finding) => finding.row_index)).toEqual([0, 1]);
  });

  it("lists a finding with no parent at the top", () => {
    const alone: Row = { ...sampleRow(0, "S-9", 1), lineage: [sampleLevel("s9")] };
    const flat = buildFindingsTree(NO_LABELS, [alone]);
    expect(flat.children).toEqual([]);
    expect(flat.findings).toEqual([alone]);
  });
});

describe("sharedFieldsOf", () => {
  it("is a level's own fields, and the fields beneath it that hold one value on every finding", () => {
    const tree = buildFindingsTree(NO_LABELS, samples);
    expect(sharedFieldsOf(NO_LABELS, nodeAt(tree, "tree:schema|b1")!).map((entry) => entry.field)).toEqual(["label", "batch.n", "reading"]);
    expect(sharedFieldsOf(NO_LABELS, tree)).toEqual([]);
  });
});

describe("displayText", () => {
  it("prints each quantity of a cell with several", () => {
    const row = { ...samples[0]!, fields: { reading: [reading, { ...reading, asPrinted: "5", scale: "count", lower: undefined, upper: undefined }] } };
    expect(displayText(row, "reading")).toBe("1.2–3.4 (ratio), 5 (count)");
  });
});
