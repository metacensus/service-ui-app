import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps, ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Tree } from "@metacensus/library-ui";
import { buildFindingsTree } from "@/features/reviewer-workspace/model/drilldown/shape";
import type { PaperMeta } from "@/features/reviewer-workspace/types";
import { colourRow, colourTerms, sampleLevel, samples, unreadTerms } from "@/features/reviewer-workspace/model/drilldown/fixtures";
import { CleanTree, findingKey } from "./CleanTree";

const paper = { paper_id: "Paper_A", title: "Paper A" } as PaperMeta;

function cleanTree(onSelect = vi.fn(), selected: string | null = null) {
  const props: ComponentProps<typeof CleanTree> = {
    paper,
    paperName: "2021 Smith",
    tree: buildFindingsTree(unreadTerms, samples),
    expanded: ["tree:schema|b1"],
    onExpandedChange: vi.fn(),
    matched: new Set(),
    filtering: false,
    query: "",
    selected,
    onSelect,
    terms: unreadTerms,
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
    expect(item(out, "batch Lot A")).toMatch(/>n<\/span>[^]*40/);
    expect(item(out, "S-1")).toMatch(/>n<\/span>[^]*12/);
    expect(item(out, "S-2")).toMatch(/>n<\/span>[^]*9/);
  });

  it("names each treeitem with its visible text, a field's label before its value", () => {
    const out = html();
    expect(out).toContain('aria-label="batch Lot A n 40 2 findings"');
    expect(out).toContain('aria-label="S-1 n 12 reading 1.2-3.4"');
  });

  it("names a level with no value or entity by its count alone, with no stray space", () => {
    const unnamed = { entity: "", key: "u1", keyFields: [], fields: [] };
    const rows = samples.map((row, i) => ({ ...row, lineage: [unnamed, sampleLevel(`s${i}`)] }));
    const props = { ...cleanTree().props, tree: buildFindingsTree(unreadTerms, rows) };
    expect(renderToStaticMarkup(<CleanTree {...props} />)).toContain('aria-label="2 findings"');
  });

  it("shows a quantity as the run printed it", () => {
    expect(html()).toContain("1.2-3.4");
  });

  it("names a retired entry by the one that replaced it, and an entity in a member's words", () => {
    const props = { ...cleanTree().props, tree: buildFindingsTree(colourTerms, [colourRow]), terms: colourTerms };
    const out = renderToStaticMarkup(<CleanTree {...props} />);
    expect(out).toContain("Scarlet");
    expect(out).not.toMatch(/crimson|colour_batch/);
  });
});
