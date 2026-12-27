import { describe, expect, it } from "vitest";
import type { Row } from "@/features/reviewer-workspace/types";
import { rowMatchesQuery, tableCellText } from "./groupedFindings";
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

describe("tableCellText", () => {
  const empty = (certainty?: "abstained"): Row => ({
    row_index: 0,
    identity: {},
    fields: {},
    values: {},
    provenance: certainty ? { size: { type: "paper", extraction_certainty: certainty, reasoning: "", sources: [] } } : {},
  });

  it("reads an abstention and an empty grade through the run's certainty words", () => {
    expect(tableCellText(unreadTerms, empty("abstained"), "size")).toBe("Abstained — not recoverable from source");
    expect(tableCellText(unreadTerms, empty(), "size")).toBe("Not recorded");
  });
});

describe("tableCellText's certainty words", () => {
  const marked = { ...unreadTerms, certainty: (word: string) => `<${word}>` };
  const empty = (certainty?: "abstained"): Row => ({
    row_index: 0,
    identity: {},
    fields: {},
    values: {},
    provenance: certainty ? { size: { type: "paper", extraction_certainty: certainty, reasoning: "", sources: [] } } : {},
  });

  it("come from the run's certainty family, keyed Missing and the empty grade", () => {
    expect(tableCellText(marked, empty("abstained"), "size")).toBe("<Missing> — not recoverable from source");
    expect(tableCellText(marked, empty(), "size")).toBe("<>");
  });
});
