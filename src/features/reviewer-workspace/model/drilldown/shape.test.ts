import { describe, expect, it } from "vitest";
import type { Run } from "@metacensus/library-api";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import type { Row } from "@/features/reviewer-workspace/types";
import { displayText } from "./groupedFindings";
import { FIELD_MAP_FIELDS } from "./fieldMap";
import { batchLevel, batchRun, reading, sampleLevel, sampleRow, samples } from "./fixtures";
import { buildFindingsTree, identityOf, levelLabel, readerOf } from "./shape";

const frameWith = (names: readonly string[]) =>
  ({ frames: [{ version: "v1", sha256: "", entities: [{ name: "finding", parent: "", key: [], fields: names.map((name) => ({ name })) }] }] }) as unknown as Run;

describe("readerOf", () => {
  it("reads through the field map a run's frame holds every field of, and through the schema otherwise", () => {
    expect(readerOf(frameWith(FIELD_MAP_FIELDS), "v1")).toBe("fieldMap");
    expect(readerOf(frameWith(FIELD_MAP_FIELDS.slice(1)), "v1")).toBe("schema");
    expect(readerOf(batchRun, "v2")).toBe("schema");
    expect(readerOf(frameWith(FIELD_MAP_FIELDS), "v9")).toBe("schema");
  });
});

describe("identityOf", () => {
  it("is the entity's key, else its first field that holds a value", () => {
    expect(identityOf(NO_LABELS, samples[0], sampleLevel("s0")).map((e) => e.text)).toEqual(["S-1"]);
    const unkeyed = { ...batchLevel, keyFields: [] };
    expect(identityOf(NO_LABELS, samples[0], unkeyed).map((e) => e.text)).toEqual(["Lot A"]);
    expect(levelLabel(NO_LABELS, { ...samples[0], fields: {} }, unkeyed)).toBe("Batch");
  });
});

describe("buildFindingsTree over a run read through its schema", () => {
  const tree = buildFindingsTree(NO_LABELS, samples, "variant_first", "schema");

  it("makes a level of each ancestor row, its findings beneath", () => {
    expect(tree.children.map((child) => [child.valueText, child.rows.length])).toEqual([["Lot A", 2]]);
    expect(tree.children[0].findings?.map((finding) => finding.row_index)).toEqual([0, 1]);
  });

  it("lists a finding with no parent at the top", () => {
    const alone: Row = { ...sampleRow(0, "S-9", 1), lineage: [sampleLevel("s9")] };
    const flat = buildFindingsTree(NO_LABELS, [alone], "variant_first", "schema");
    expect(flat.children).toEqual([]);
    expect(flat.findings).toEqual([alone]);
  });
});

describe("displayText", () => {
  it("prints each quantity of a cell with several", () => {
    const row = { ...samples[0]!, fields: { reading: [reading, { ...reading, asPrinted: "5", scale: "count", lower: undefined, upper: undefined }] } };
    expect(displayText(row, "reading")).toBe("1.2–3.4 (ratio), 5 (count)");
  });
});
