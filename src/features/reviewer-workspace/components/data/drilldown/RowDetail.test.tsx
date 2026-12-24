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
      <RowDetail paper={paper} row={samples[0]!} query="" selectedKey="" onSelect={vi.fn()} labels={NO_LABELS} />
    );
    expect(out.indexOf("Sample")).toBeGreaterThan(-1);
    expect(out.indexOf("Sample")).toBeLessThan(out.indexOf("Batch"));
  });
});
