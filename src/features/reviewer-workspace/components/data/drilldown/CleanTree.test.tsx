import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps, ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Tree } from "@metacensus/library-ui";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import { buildPaperTree } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { buildFindingsTree } from "@/features/reviewer-workspace/model/drilldown/shape";
import type { PaperMeta, Row, RowLevel } from "@/features/reviewer-workspace/types";
import { CleanControls, CleanTree, findingKey } from "./CleanTree";

const paper = { paper_id: "Paper_A", title: "Paper A" } as PaperMeta;

const row = (rowIndex: number, entity: string, effect: number): Row => ({
  row_index: rowIndex,
  identity: {},
  fields: { entity_id: entity, outcome_id: "neutropenia", effect_size: effect },
  provenance: {},
});

const rows = [row(0, "c.1905+1G>A", 2.1), row(1, "c.2846A>T", 1.4), row(2, "c.1679T>G", 3.2)];

function cleanTree(onSelect = vi.fn(), selected: string | null = null) {
  const props: ComponentProps<typeof CleanTree> = {
    paper,
    paperName: "2021 Smith",
    tree: buildPaperTree(NO_LABELS, rows, "variant_first"),
    expanded: [],
    onExpandedChange: vi.fn(),
    matched: new Set(),
    filtering: false,
    query: "",
    selected,
    onSelect,
    labels: NO_LABELS,
  };
  return { props, tree: CleanTree(props) as ReactElement<ComponentProps<typeof Tree>> };
}

describe("CleanTree", () => {
  it("draws each finding as a treeitem, the selected one marked", () => {
    const { props } = cleanTree(vi.fn(), findingKey(1));
    const html = renderToStaticMarkup(<CleanTree {...props} />);
    expect(html).toContain('role="tree"');
    expect(html.match(/role="treeitem"/g)).toHaveLength(3);
    expect(html).toMatch(/aria-selected="true" aria-label="c\.2846A&gt;T · Effect 1\.4"/);
    expect(html).not.toContain("<button");
  });

  it("reports a selected finding as its row Selection", () => {
    const onSelect = vi.fn();
    const { tree } = cleanTree(onSelect);
    tree.props.onSelectionChange?.(findingKey(1));
    expect(onSelect).toHaveBeenCalledWith(
      { kind: "row", paperId: "Paper_A", rowIndex: 1, field: "effect_size" },
      findingKey(1)
    );
  });
});

describe("CleanTree over a run whose schema differs from the topic's", () => {
  const batch: RowLevel = { entity: "batch", key: "b1", keyFields: ["label"], fields: ["label", "batch.n"] };
  const sample = (key: string): RowLevel => ({ entity: "sample", key, keyFields: ["code"], fields: ["code", "sample.n", "reading"] });
  const reading = {
    asPrinted: "1.2-3.4",
    scale: "ratio",
    value: "",
    lower: { asPrinted: "1.2", value: "1.2" },
    upper: { asPrinted: "3.4", value: "3.4" },
  };
  const sampleRow = (rowIndex: number, code: string, n: number): Row => ({
    row_index: rowIndex,
    identity: {},
    fields: { label: "Lot A", "batch.n": 40, code, "sample.n": n, reading },
    provenance: {},
    lineage: [batch, sample(`s${rowIndex}`)],
  });
  const samples = [sampleRow(0, "S-1", 12), sampleRow(1, "S-2", 9)];

  const html = () =>
    renderToStaticMarkup(
      <CleanTree
        paper={paper}
        paperName="2021 Smith"
        tree={buildFindingsTree(NO_LABELS, samples, "variant_first")}
        expanded={["tree:schema|b1"]}
        onExpandedChange={vi.fn()}
        matched={new Set()}
        filtering={false}
        query=""
        selected={null}
        onSelect={vi.fn()}
        labels={NO_LABELS}
      />
    );

  it("reads no finding as a dash, each by its entity's key", () => {
    const out = html();
    expect(out).toContain("S-1");
    expect(out).toContain("S-2");
    expect(out).not.toContain("—");
  });

  it("shows a group's count and a finding's count each beside its own row", () => {
    const out = html();
    expect(out).toMatch(/Lot A[\s\S]*N<\/span>[\s\S]*40/);
    expect(out).toMatch(/S-1[\s\S]*N<\/span>[\s\S]*12/);
    expect(out).toMatch(/S-2[\s\S]*N<\/span>[\s\S]*9/);
  });

  it("shows a quantity's bounds and scale", () => {
    expect(html()).toContain("1.2–3.4 (ratio)");
  });

  it("offers no ordering of the topic's field map", () => {
    expect(renderToStaticMarkup(<CleanControls query="" onQueryChange={vi.fn()} orders={false} order="variant_first" onOrderChange={vi.fn()} />)).not.toContain("By variant");
  });
});
