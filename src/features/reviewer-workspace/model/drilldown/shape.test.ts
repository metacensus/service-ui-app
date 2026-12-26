import { describe, expect, it } from "vitest";
import type { Row } from "@/features/reviewer-workspace/types";
import { displayText, missingText } from "./groupedFindings";
import { colourLevel, colourRow, colourTerms, batchLevel, sampleLevel, sampleRow, samples, unreadTerms } from "./fixtures";
import { buildFindingsTree, fieldNameOf, identityOf, levelLabel, nodeAt, ownFieldsOf, sharedFieldsOf } from "./shape";

describe("identityOf", () => {
  it("is the entity's key, else its first field that holds a value", () => {
    expect(identityOf(unreadTerms, samples[0], sampleLevel("s0")).map((e) => e.text)).toEqual(["S-1"]);
    const unkeyed = { ...batchLevel, keyFields: [] };
    expect(identityOf(unreadTerms, samples[0], unkeyed).map((e) => e.text)).toEqual(["Lot A"]);
    expect(levelLabel(unreadTerms, { ...samples[0], fields: {}, values: {} }, unkeyed)).toBe("batch");
  });

  it("names each field under its entity", () => {
    expect(ownFieldsOf(unreadTerms, samples[0], sampleLevel("s0")).map((e) => e.name)).toEqual(["n", "reading"]);
    expect(fieldNameOf(samples[0], "batch.n")).toBe("n");
  });
});

describe("buildFindingsTree", () => {
  const tree = buildFindingsTree(unreadTerms, samples);

  it("makes a level of each ancestor row, its findings beneath", () => {
    expect(tree.children.map((child) => [child.valueText, child.rows.length])).toEqual([["Lot A", 2]]);
    expect(tree.children[0].findings?.map((finding) => finding.row_index)).toEqual([0, 1]);
  });

  it("lists a finding with no parent at the top", () => {
    const alone: Row = { ...sampleRow(0, "S-9", 1), lineage: [sampleLevel("s9")] };
    const flat = buildFindingsTree(unreadTerms, [alone]);
    expect(flat.children).toEqual([]);
    expect(flat.findings).toEqual([alone]);
  });
});

describe("sharedFieldsOf", () => {
  it("is a level's own fields, and the fields beneath it that hold one value on every finding", () => {
    const tree = buildFindingsTree(unreadTerms, samples);
    expect(sharedFieldsOf(unreadTerms, nodeAt(tree, "tree:schema|b1")!).map((entry) => entry.field)).toEqual(["label", "batch.n", "reading"]);
    expect(sharedFieldsOf(unreadTerms, tree)).toEqual([]);
  });
});

describe("displayText", () => {
  it("prints each quantity of a cell with several", () => {
    const [first] = samples[0]!.values.reading!;
    const second = { ...first!, quantity: { ...first!.quantity!, asPrinted: "5", scale: "count", lower: undefined, upper: undefined } };
    const row = { ...samples[0]!, values: { reading: [first!, second] } };
    expect(displayText(unreadTerms, row, "reading")).toBe("1.2-3.4, 5");
  });

  it("reads a retired id as the entry that replaced it, and a missing reason in words", () => {
    expect(displayText(colourTerms, colourRow, "colour")).toBe("Scarlet");
    expect(identityOf(colourTerms, colourRow, colourLevel).map((e) => e.text)).toEqual(["Scarlet"]);
    expect(missingText(colourTerms, colourRow, "note")).toBe("Not reported");
    for (const text of [displayText(colourTerms, colourRow, "colour"), missingText(colourTerms, colourRow, "note")])
      expect(text).not.toMatch(/crimson|_/);
  });

  it("shows an id the vocabularies do not read as unread, never as the id", () => {
    expect(displayText(unreadTerms, colourRow, "colour")).not.toContain("crimson");
  });
});
