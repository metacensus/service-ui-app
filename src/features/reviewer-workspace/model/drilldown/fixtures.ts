// A synthetic run whose schema is not a topic's: batches of samples, both holding `n`, and colour batches whose colour a vocabulary lists.

import { Value_Kind, type Run, type Value, type Vocabulary } from "@metacensus/library-api";
import { termsOf, UNREAD } from "@/features/extraction";
import type { Row, RowLevel } from "@/features/reviewer-workspace/types";

const value = (kind: Value_Kind, fields: Partial<Value>): Value => ({ kind, text: "", number: "", flag: false, missing: "", ...fields });
export const textValue = (text: string) => value(Value_Kind.Text, { text });
const numberValue = (number: string) => value(Value_Kind.Number, { number });
export const termValue = (vocabulary: string, id: string, printed = "") => value(Value_Kind.Term, { term: { vocabulary, id, printed } });
const missingValue = (missing: string) => value(Value_Kind.Missing, { missing });

export const batchLevel: RowLevel = { entity: "batch", key: "b1", keyFields: ["label"], fields: ["label", "batch.n"] };

export const sampleLevel = (key: string): RowLevel => ({
  entity: "sample",
  key,
  keyFields: ["code"],
  fields: ["code", "sample.n", "reading"],
});

const reading = {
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
  fields: { label: "Lot A", "batch.n": 40, code, "sample.n": n, reading: reading.asPrinted },
  values: {
    label: [textValue("Lot A")],
    "batch.n": [numberValue("40")],
    code: [textValue(code)],
    "sample.n": [numberValue(String(n))],
    reading: [value(Value_Kind.Quantity, { quantity: reading })],
  },
  provenance: {},
  lineage: [batchLevel, sampleLevel(`s${rowIndex}`)],
});

export const samples = [sampleRow(0, "S-1", 12), sampleRow(1, "S-2", 9)];

/** The terms of a run whose vocabularies are not read. */
export const unreadTerms = UNREAD;

/** A vocabulary whose entry `crimson` was retired for `scarlet`. */
export const colourTerms = termsOf(undefined, [
    {
      name: "colour",
      entries: [
        { id: "red", label: "Red" },
        { id: "scarlet", label: "Scarlet" },
      ],
      retired: [{ oldId: "crimson", reason: "merged", replacedBy: "scarlet" }],
    },
] as unknown as Vocabulary[]);

export const colourLevel: RowLevel = { entity: "colour_batch", key: "c1", keyFields: ["colour"], fields: ["colour", "note"] };

/** A colour batch whose colour is a retired id and whose note records why it holds no value. */
export const colourRow: Row = {
  row_index: 0,
  identity: {},
  fields: { colour: "crimson", note: null },
  values: {
    colour: [termValue("colour", "crimson")],
    note: [missingValue("not_reported")],
  },
  provenance: {},
  lineage: [colourLevel],
};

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
