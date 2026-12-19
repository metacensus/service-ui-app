import type { ResultCell } from "@metacensus/library-api";

/** Every evidence key a cell cites: its own, then each rule's. A result served before the field `derivations` existed holds none. */
export const cellEvidenceKeys = (cell: Pick<ResultCell, "evidenceKeys"> & Partial<Pick<ResultCell, "derivations">>): string[] => [
  ...new Set([...cell.evidenceKeys, ...(cell.derivations ?? []).flatMap((d) => d.evidenceKeys)]),
];
