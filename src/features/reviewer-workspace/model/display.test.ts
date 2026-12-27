import { describe, expect, it } from "vitest";
import type { ProvenanceEntry } from "../types";
import { runTerms } from "@metacensus/library-ui";
import { emptyText, wordsOrEmpty } from "./display";

const terms = runTerms({});

const abstained: ProvenanceEntry = {
  type: "paper",
  extraction_certainty: "abstained",
  reasoning: "The required supplement was unavailable.",
  sources: [],
};

describe("reviewer value display", () => {
  it("tells an ordinary empty value from an abstention", () => {
    expect(emptyText(terms)).toBe("No value in extraction");
    expect(emptyText(terms, abstained)).toBe("not recoverable from the available source (Abstained)");
  });

  it("reads the abstention word from the run's certainty family", () => {
    const marked = { ...terms, certainty: (word: string) => `<${word}>` };
    expect(emptyText(marked, abstained)).toBe("not recoverable from the available source (<Missing>)");
  });

  it.each([null, undefined, ""])("labels an empty value %s without inferring source absence", (value) => {
    expect(wordsOrEmpty(value)).toBe("No value in extraction");
  });

  it("keeps words as given, zero and false included", () => {
    expect(wordsOrEmpty(0)).toBe("0");
    expect(wordsOrEmpty(false)).toBe("false");
    expect(wordsOrEmpty("Crimson")).toBe("Crimson");
  });
});
