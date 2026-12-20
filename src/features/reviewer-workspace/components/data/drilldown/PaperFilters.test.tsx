import { describe, expect, it } from "vitest";
import type { DataWorkspaceFieldOptionGroup } from "@/features/reviewer-workspace/model/dataWorkspace";
import { activeFilters } from "./PaperFilters";

const groups = [{ id: "findings", label: "Findings", options: [{ value: "n_events", label: "Events" }] }] as unknown as DataWorkspaceFieldOptionGroup[];

describe("activeFilters", () => {
  it("is empty while every filter is off", () => {
    expect(activeFilters(groups, "all", "all")).toEqual([]);
  });

  it("names the field by its label and the status in words", () => {
    expect(activeFilters(groups, "n_events", "flagged")).toEqual([
      { key: "field", text: "Field: Events" },
      { key: "status", text: "Status: Flagged" },
    ]);
  });

  it("falls back to the field's own name when no option carries it", () => {
    expect(activeFilters(groups, "other", "all")).toEqual([{ key: "field", text: "Field: other" }]);
  });
});
