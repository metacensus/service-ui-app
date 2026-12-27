import { describe, expect, it } from "vitest";
import type { Row } from "@/features/reviewer-workspace/types";
import { rowMatchesQuery } from "./groupedFindings";
import { colourRow, colourTerms, termValue, textValue, unreadTerms } from "./fixtures";

const row = (fields: Row["fields"], values: Row["values"] = {}): Row => ({ row_index: 0, identity: {}, fields, values, provenance: {} });

describe("rowMatchesQuery", () => {
  it("matches a value by its stored text and by the text the tree shows", () => {
    const arm = row({ arm: "late_onset" }, { arm: [textValue("late_onset")] });
    expect(rowMatchesQuery(unreadTerms, arm, "late_onset")).toBe(true);
    expect(rowMatchesQuery(unreadTerms, arm, "early")).toBe(false);
  });

  it("matches a list value as the tree joins it", () => {
    const sites = row({ sites: ["north", "south"] }, { sites: [textValue("north"), textValue("south")] });
    expect(rowMatchesQuery(unreadTerms, sites, "north, south")).toBe(true);
  });

  it("matches a stored id by the label its vocabulary gives it", () => {
    const red = row({ colour: "red" }, { colour: [termValue("colour", "red")] });
    expect(rowMatchesQuery(colourTerms, red, "red")).toBe(true);
    expect(rowMatchesQuery(colourTerms, red, "scarlet")).toBe(false);
    expect(rowMatchesQuery(colourTerms, colourRow, "scarlet")).toBe(true);
  });
});
