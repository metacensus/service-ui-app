import { describe, expect, it } from "vitest";
import type { ProvenanceEntry } from "../types";
import { emptyText, wordsOrEmpty } from "./display";

const abstained: ProvenanceEntry = {
  type: "paper",
  extraction_certainty: "abstained",
  reasoning: "The required supplement was unavailable.",
  sources: [],
};

describe("reviewer value display", () => {
  it("tells an ordinary empty value from an abstention", () => {
    expect(emptyText()).toBe("No value in extraction");
    expect(emptyText(abstained)).toBe("not recoverable from the available source (abstained)");
  });

  it.each([null, undefined, ""])("labels an empty value %s without inferring source absence", (value) => {
    expect(wordsOrEmpty(value)).toBe("No value in extraction");
    expect(wordsOrEmpty(value, abstained)).toBe("not recoverable from the available source (abstained)");
  });

  it("keeps words as given, zero and false included", () => {
    expect(wordsOrEmpty(0)).toBe("0");
    expect(wordsOrEmpty(false)).toBe("false");
    expect(wordsOrEmpty("Crimson")).toBe("Crimson");
  });
});
