import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import { samples } from "@/features/reviewer-workspace/model/drilldown/fixtures";
import { buildFindingsTree, type Reader } from "@/features/reviewer-workspace/model/drilldown/shape";
import type { PaperMeta, Row } from "@/features/reviewer-workspace/types";
import RowDetail from "./RowDetail";

const paper = { paper_id: "Paper_A", title: "Paper A" } as PaperMeta;
const finding = (rowIndex: number, fields: Row["fields"]): Row => ({ row_index: rowIndex, identity: {}, fields, provenance: {} });

const detail = (row: Row, reader: Reader) =>
  renderToStaticMarkup(
    <RowDetail paper={paper} row={row} query="" selectedKey="" onSelect={vi.fn()} groupVaryingCount={0} labels={NO_LABELS} reader={reader} />
  );

describe("a finding's detail and its tree read alike", () => {
  const full = finding(0, { entity_id: "c.1A>G", outcome_id: "neutropenia", effect_size: 2.1 });
  const sparse = finding(1, { entity_id: "c.2T>G" });

  it("by the topic's field map, a sparse finding beside full ones", () => {
    expect(buildFindingsTree(NO_LABELS, [full, sparse], "variant_first", "fieldMap").findings).toBeUndefined();
    expect(detail(sparse, "fieldMap")).toContain("Variant");
    expect(detail(full, "fieldMap")).toContain("Outcome");
  });

  it("by the run's schema, a group per row of the finding's lineage", () => {
    const [row] = samples;
    expect(buildFindingsTree(NO_LABELS, samples, "variant_first", "schema").findings).toEqual([]);
    const out = detail(row!, "schema");
    expect(out.indexOf("Sample")).toBeGreaterThan(-1);
    expect(out.indexOf("Sample")).toBeLessThan(out.indexOf("Batch"));
  });
});
