import { describe, expect, it } from "vitest";
import { NO_LABELS } from "@/features/reviewer-workspace/data/api";
import type { Row } from "@/features/reviewer-workspace/types";
import { rowMatchesQuery } from "./groupedFindings";

const row = (fields: Row["fields"]): Row => ({ row_index: 0, identity: {}, fields, provenance: {} });

describe("rowMatchesQuery", () => {
  it("matches a snake_case value by the words the tree shows", () => {
    expect(rowMatchesQuery(NO_LABELS, row({ arm: "late_onset" }), "late onset")).toBe(true);
    expect(rowMatchesQuery(NO_LABELS, row({ arm: "late_onset" }), "late_onset")).toBe(true);
  });

  it("matches a list value as the tree joins it", () => {
    expect(rowMatchesQuery(NO_LABELS, row({ sites: ["north_ward", "south"] }), "north ward, south")).toBe(true);
  });

  it("matches a stored ID by its vocabulary label, and nothing else", () => {
    const labels = { ...NO_LABELS, id_labels: { site: { s1: "North ward" } } };
    expect(rowMatchesQuery(labels, row({ site: "s1" }), "north")).toBe(true);
    expect(rowMatchesQuery(labels, row({ site: "s1" }), "south")).toBe(false);
  });
});
