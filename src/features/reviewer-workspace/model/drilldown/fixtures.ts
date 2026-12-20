// A synthetic run whose schema is not a topic's: batches of samples, both holding `n`.

import type { Run } from "@metacensus/library-api";
import type { Row, RowLevel } from "@/features/reviewer-workspace/types";

export const batchLevel: RowLevel = { entity: "batch", key: "b1", keyFields: ["label"], fields: ["label", "batch.n"] };

export const sampleLevel = (key: string): RowLevel => ({
  entity: "sample",
  key,
  keyFields: ["code"],
  fields: ["code", "sample.n", "reading"],
});

export const reading = {
  asPrinted: "1.2-3.4",
  scale: "ratio",
  value: "",
  lower: { asPrinted: "1.2", value: "1.2" },
  upper: { asPrinted: "3.4", value: "3.4" },
};

/** A sample of the batch "Lot A", read through its schema. */
export const sampleRow = (rowIndex: number, code: string, n: number): Row => ({
  row_index: rowIndex,
  identity: {},
  fields: { label: "Lot A", "batch.n": 40, code, "sample.n": n, reading },
  provenance: {},
  lineage: [batchLevel, sampleLevel(`s${rowIndex}`)],
});

export const samples = [sampleRow(0, "S-1", 12), sampleRow(1, "S-2", 9)];

/** The run's frame: `n` is a field of both entities. */
export const batchRun = {
  frames: [
    {
      version: "v2",
      sha256: "",
      entities: [
        { name: "batch", parent: "", key: ["label"], fields: [{ name: "label" }, { name: "n" }] },
        { name: "sample", parent: "batch", key: ["code"], fields: [{ name: "code" }, { name: "n" }, { name: "reading" }] },
      ],
    },
  ],
} as unknown as Run;
