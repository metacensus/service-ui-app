import { describe, expect, it } from "vitest";

import type { FrameRead } from "../data/api-schema";
import { mappingOf } from "./schemaMapping";

const field = (name: string, over: { printedField?: string; mode?: string; type?: string; vocabulary?: string } = {}) => ({
  name,
  type: "string",
  description: "",
  mode: "free",
  required: false,
  vocabulary: "",
  printedField: "",
  missingReasons: [],
  ...over,
});
const frame = (entities: FrameRead["entities"]) => ({ entities }) as FrameRead;

const entities: FrameRead["entities"] = [
  {
    name: "sample",
    parent: "",
    key: ["id"],
    fields: [
      field("id"),
      field("label_printed", { mode: "stated" }),
      field("label", { printedField: "label_printed", mode: "read" }),
      field("label_stated", { printedField: "label_printed", mode: "stated" }),
      field("label_code", { printedField: "label_printed", mode: "read" }),
      field("note"),
      field("batch_printed", { mode: "stated" }),
      field("size", { printedField: "size_printed" }),
      field("caption", { mode: "stated" }),
      field("count", { mode: "stated", type: "number" }),
      field("unit", { mode: "stated", vocabulary: "units" }),
    ],
  },
  { name: "site", parent: "", key: ["id"], fields: [field("id"), field("note")] },
];

describe("mappingOf", () => {
  const mapping = mappingOf(frame(entities), "sample");

  it("lists each printed field with the fields that read it, in the entity's order", () => {
    expect(mapping.printed.map((p) => [p.key, p.kind, p.readers.map((r) => r.key)])).toEqual([
      ["label_printed", "wording", ["label", "label_stated", "label_code"]],
      ["size_printed", "wording", ["size"]],
    ]);
    expect(mapping.printed[0]!.readers.every((r) => r.kind === "field")).toBe(true);
  });

  it("lists fields with no printed field, leaving out printed and stated ones", () => {
    expect(mapping.unprinted.map((e) => e.key)).toEqual(["id", "note", "count", "unit"]);
  });

  it("lists stated string fields with no vocabulary that no field reads; a stated number or vocabulary field is a plain field", () => {
    expect(mapping.unread.map((e) => [e.key, e.kind])).toEqual([
      ["batch_printed", "wording"],
      ["caption", "wording"],
    ]);
  });

  it("names a field qualified by its entity where two entities share the name", () => {
    expect(mapping.unprinted.map((e) => e.name)).toEqual(["sample.id", "sample.note", "count", "unit"]);
    expect(mapping.printed[0]!.name).toBe("label_printed");
  });

  it("is empty for an entity the frame does not hold", () => {
    expect(mappingOf(frame(entities), "nowhere")).toEqual({ printed: [], unprinted: [], unread: [] });
  });
});
