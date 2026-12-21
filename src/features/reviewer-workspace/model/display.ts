// Small display helpers for extracted values and row identity.

import type { Identity, ProvenanceEntry, QuantityValue } from "../types";

export const fmt = (n: number) => n.toLocaleString("en-US");

export const count = (n: number, one: string, many: string) =>
  `${fmt(n)} ${n === 1 ? one : many}`;

export const isQuantity = (value: unknown): value is QuantityValue =>
  typeof value === "object" && value !== null && "scale" in value && "asPrinted" in value;

/** A quantity as printed, with its bounds where it is a range and its scale after it: "1.2–3.4 (ratio)". */
export function quantityText({ asPrinted, scale, value, lower, upper }: QuantityValue): string {
  const range =
    lower && upper
      ? `${lower.asPrinted || lower.value}–${upper.asPrinted || upper.value}`
      : lower
        ? `≥ ${lower.asPrinted || lower.value}`
        : upper
          ? `≤ ${upper.asPrinted || upper.value}`
          : "";
  const shown = range || asPrinted || value;
  return scale ? `${shown} (${scale})` : shown;
}

export function displayValue(
  value: unknown,
  provenance?: ProvenanceEntry | null
): string {
  if (value === null || value === undefined || value === "") {
    return provenance?.extraction_certainty === "abstained"
      ? "not recoverable from the available source (abstained)"
      : "No value in extraction";
  }
  if (value === "not_applicable") return "not applicable";
  if (value === "not_stated") return "not stated";
  if (isQuantity(value)) return quantityText(value);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** Identity entries worth showing as chips, in stable order, sans document_id. */
export function identityChips(identity: Identity): [string, string][] {
  return Object.entries(identity)
    .filter(([key, value]) => key !== "document_id" && value != null)
    .map(([key, value]) => [key, String(value)]);
}
