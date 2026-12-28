// Small display helpers for extracted values and row identity.

import type { RunTerms } from "@metacensus/library-ui";
import type { ProvenanceEntry } from "../types";

export const fmt = (n: number) => n.toLocaleString("en-US");

export const count = (n: number, one: string, many: string) =>
  `${fmt(n)} ${n === 1 ? one : many}`;

const NO_VALUE = "No value in extraction";

/** What a value that holds nothing says; an abstention says so. */
export function emptyText(terms: RunTerms, provenance?: ProvenanceEntry | null): string {
  return provenance?.extraction_certainty === "abstained"
    ? `not recoverable from the available source (${terms.certainty("Missing")})`
    : NO_VALUE;
}

/** A value already in words, or what an empty one says. */
export const wordsOrEmpty = (words: unknown): string =>
  words === null || words === undefined || words === "" ? NO_VALUE : String(words);
