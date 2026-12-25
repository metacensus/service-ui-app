// Small display helpers for extracted values and row identity.

import type { Identity, ProvenanceEntry } from "../types";

export const fmt = (n: number) => n.toLocaleString("en-US");

export const count = (n: number, one: string, many: string) =>
  `${fmt(n)} ${n === 1 ? one : many}`;

/** What a value that holds nothing says; an abstention says so. */
export function emptyText(provenance?: ProvenanceEntry | null): string {
  return provenance?.extraction_certainty === "abstained"
    ? "not recoverable from the available source (abstained)"
    : "No value in extraction";
}

/** A value already in words, or what an empty one says. */
export const wordsOrEmpty = (words: unknown, provenance?: ProvenanceEntry | null): string =>
  words === null || words === undefined || words === "" ? emptyText(provenance) : String(words);

/** Identity entries worth showing as chips, in stable order, sans document_id. */
function identityChips(identity: Identity): [string, string][] {
  return Object.entries(identity)
    .filter(([key, value]) => key !== "document_id" && value != null)
    .map(([key, value]) => [key, String(value)]);
}
