import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps, ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Tree } from "@metacensus/library-ui";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import { buildFindingsTree } from "@/features/reviewer-workspace/model/drilldown/shape";
import type { PaperMeta } from "@/features/reviewer-workspace/types";
import { sampleLevel, samples } from "@/features/reviewer-workspace/model/drilldown/fixtures";
import { CleanTree, findingKey } from "./CleanTree";

const paper = { paper_id: "Paper_A", title: "Paper A" } as PaperMeta;

function cleanTree(onSelect = vi.fn(), selected: string | null = null) {
  const props: ComponentProps<typeof CleanTree> = {
    paper,
    paperName: "2021 Smith",
    tree: buildFindingsTree(NO_LABELS, samples),
    expanded: ["tree:schema|b1"],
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
  it("draws each level and finding as a treeitem, the selected one marked", () => {
    const { props } = cleanTree(vi.fn(), findingKey(1));
    const html = renderToStaticMarkup(<CleanTree {...props} />);
    expect(html).toContain('role="tree"');
    expect(html.match(/role="treeitem"/g)).toHaveLength(3);
    expect(html).toMatch(/aria-selected="true" aria-label="S-2/);
    expect(html).not.toContain("<button");
  });

  it("reports a selected finding as its row Selection, on its entity's key", () => {
    const onSelect = vi.fn();
    const { tree } = cleanTree(onSelect);
    tree.props.onSelectionChange?.(findingKey(1));
    expect(onSelect).toHaveBeenCalledWith({ kind: "row", paperId: "Paper_A", rowIndex: 1, field: "code" }, findingKey(1));
  });

  const html = () => renderToStaticMarkup(<CleanTree {...cleanTree().props} />);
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
    expect(item(out, "Batch Lot A")).toMatch(/N<\/span>[^]*40/);
    expect(item(out, "S-1")).toMatch(/N<\/span>[^]*12/);
    expect(item(out, "S-2")).toMatch(/N<\/span>[^]*9/);
  });

  it("names each treeitem with its visible text, a field's label before its value", () => {
    const out = html();
    expect(out).toContain('aria-label="Batch Lot A N 40 2 findings"');
    expect(out).toContain('aria-label="S-1 N 12 Reading 1.2–3.4 (ratio)"');
  });

  it("names a level with no value or entity by its count alone, with no stray space", () => {
    const unnamed = { entity: "", key: "u1", keyFields: [], fields: [] };
    const rows = samples.map((row, i) => ({ ...row, lineage: [unnamed, sampleLevel(`s${i}`)] }));
    const props = { ...cleanTree().props, tree: buildFindingsTree(NO_LABELS, rows) };
    expect(renderToStaticMarkup(<CleanTree {...props} />)).toContain('aria-label="2 findings"');
  });

  it("shows a quantity's bounds and scale", () => {
    expect(html()).toContain("1.2–3.4 (ratio)");
  });
});
