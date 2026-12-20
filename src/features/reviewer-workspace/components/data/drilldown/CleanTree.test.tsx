import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps, ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Tree } from "@metacensus/library-ui";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import { buildPaperTree } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { buildFindingsTree } from "@/features/reviewer-workspace/model/drilldown/shape";
import type { PaperMeta, Row } from "@/features/reviewer-workspace/types";
import { samples } from "@/features/reviewer-workspace/model/drilldown/fixtures";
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
  const html = () =>
    renderToStaticMarkup(
      <CleanTree
        paper={paper}
        paperName="2021 Smith"
        tree={buildFindingsTree(NO_LABELS, samples, "variant_first", "schema")}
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
  // The treeitem whose label starts with `label`.
  const item = (out: string, label: string) => out.split('role="treeitem"').find((part) => part.includes(`aria-label="${label}`)) ?? "";

  it("reads no finding as a dash, each by its entity's key", () => {
    const out = html();
    expect(out).toContain("S-1");
    expect(out).toContain("S-2");
    expect(out).not.toContain("—");
  });

  it("shows a group's count and a finding's count each beside its own row", () => {
    const out = html();
    expect(item(out, "Lot A")).toMatch(/N<\/span>[^]*40/);
    expect(item(out, "S-1")).toMatch(/N<\/span>[^]*12/);
    expect(item(out, "S-2")).toMatch(/N<\/span>[^]*9/);
  });

  it("shows a quantity's bounds and scale", () => {
    expect(html()).toContain("1.2–3.4 (ratio)");
  });

  it("names the orderings by what nests in what, under a visible label", () => {
    const out = renderToStaticMarkup(<CleanControls query="" onQueryChange={vi.fn()} orders order="variant_first" onOrderChange={vi.fn()} />);
    expect(out).toContain("Order");
    expect(out).toContain("Variant, then outcome");
    expect(out).toContain("Outcome, then variant");
  });

  it("shows no ordering where the topic's field map does not apply", () => {
    const out = renderToStaticMarkup(<CleanControls query="" onQueryChange={vi.fn()} orders={false} order="variant_first" onOrderChange={vi.fn()} />);
    expect(out).toContain("Search findings");
    expect(out).not.toContain("Order");
    expect(out).not.toContain('type="radio"');
  });
});
