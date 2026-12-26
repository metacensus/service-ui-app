import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import { samples } from "@/features/reviewer-workspace/model/drilldown/fixtures";
import RowDetail from "./RowDetail";
import type { PaperMeta } from "@/features/reviewer-workspace/types";

const paper = { paper_id: "Paper_A", title: "Paper A" } as PaperMeta;

describe("a finding's detail", () => {
  it("lists a group per row of the finding's lineage, the finding's own first", () => {
    const out = renderToStaticMarkup(
      <RowDetail paper={paper} paperName="2023 Smith" row={samples[0]!} query="" selectedKey="" onSelect={vi.fn()} labels={NO_LABELS} />
    );
    expect(out.indexOf("Sample")).toBeGreaterThan(-1);
    expect(out.indexOf("Sample")).toBeLessThan(out.indexOf("Batch"));
  });

  it("names the paper as readers cite it, never by stored id or row_index", () => {
    const out = renderToStaticMarkup(
      <RowDetail paper={paper} paperName="2023 Smith" row={samples[0]!} query="" selectedKey="" onSelect={vi.fn()} labels={NO_LABELS} />
    );
    expect(out).toContain("2023 Smith");
    expect(out).toContain("S-1");
    expect(out).not.toContain("Paper_A");
    expect(out).not.toContain("row_index");
  });
});
