import { Value_Kind, type Result, type Value } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import type { FrameRead } from "../data/api-schema";
import { columnsOf, kindOf } from "./schemaColumns";

const field = (name: string, printedField = "") => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", printedField, missingReasons: [] });
const entities = [
  // "label" and "alias" both read "printed"; "orphan_printed" is read by no field.
  { name: "sample", parent: "", key: ["id"], fields: [field("id"), field("printed"), field("label", "printed"), field("alias", "printed"), field("orphan_printed"), field("note"), field("empty")] },
  { name: "other", parent: "", key: [], fields: [field("note")] },
] as FrameRead["entities"];

const text = (kind: Value_Kind): Value => ({ kind, text: "x", number: "", flag: false, missing: kind === Value_Kind.Missing ? "not_reported" : "" }) as Value;
const result = (paperId: string, entity: string, cells: Record<string, Value_Kind>): Result =>
  ({
    id: `res-${paperId}`, topicId: "t", runId: "r", paperId, schemaVersion: "v1", evidence: [],
    rows: [{ entity, key: "k", parentKey: "", cells: Object.entries(cells).map(([name, kind]) => ({ field: name, values: [text(kind)] })) }],
  }) as unknown as Result;

const shown = (...ids: string[]) => new Set(ids);
const sample = (results: Result[], papers = shown("p1", "p2")) => columnsOf(entities, results, papers).get("sample")!;

describe("columnsOf", () => {
  it("folds a printed field into each field that reads it, and keeps one no field reads", () => {
    expect(sample([]).map((c) => [c.field, c.printed])).toEqual([
      ["id", undefined], ["label", "printed"], ["alias", "printed"], ["orphan_printed", undefined], ["note", undefined], ["empty", undefined],
    ]);
  });

  it("names a field as the summary does, qualified where two entities share it", () => {
    expect(sample([]).find((c) => c.field === "note")!.name).toBe("sample.note");
    expect(columnsOf(entities, [], shown()).get("other")![0].name).toBe("other.note");
  });

  it("fills a column from its field or from its folded printed field", () => {
    const filled = sample([result("p1", "sample", { id: Value_Kind.Text, printed: Value_Kind.Text }), result("p2", "sample", { orphan_printed: Value_Kind.Number })]);
    expect(Object.fromEntries(filled.map((c) => [c.field, c.filled]))).toEqual({
      id: true, label: true, alias: true, orphan_printed: true, note: false, empty: false,
    });
  });

  it("leaves a column whose values are all Missing unfilled", () => {
    const columns = sample([result("p1", "sample", { note: Value_Kind.Missing, id: Value_Kind.Text }), result("p2", "sample", { note: Value_Kind.Missing })]);
    expect(columns.find((c) => c.field === "note")!.filled).toBe(false);
    expect(sample([result("p1", "sample", { note: Value_Kind.Missing }), result("p2", "sample", { note: Value_Kind.Text })]).find((c) => c.field === "note")!.filled).toBe(true);
  });

  it("counts only the shown papers' results, and only the entity's own rows", () => {
    const results = [result("p1", "sample", { note: Value_Kind.Text }), result("p3", "sample", { empty: Value_Kind.Text }), result("p1", "other", { note: Value_Kind.Text })];
    const columns = sample(results, shown("p1"));
    expect(columns.filter((c) => c.filled).map((c) => c.field)).toEqual(["note"]);
    expect(columnsOf(entities, results, shown("p1")).get("other")![0].filled).toBe(true);
    expect(sample(results, shown()).some((c) => c.filled)).toBe(false);
  });
});

describe("kindOf", () => {
  const entity = { name: "e", parent: "", key: ["id"], fields: [] } as unknown as FrameRead["entities"][number];
  const kind = (over: Partial<ReturnType<typeof field>> & { computed?: { fromField: string; via: string } }) => kindOf(entity, { ...field("x"), ...over } as unknown as FrameRead["entities"][number]["fields"][number]);

  it("takes the first kind that holds, in order: key, computed, term, number, text", () => {
    expect(kind({ name: "id", vocabulary: "v", type: "number", computed: { fromField: "a", via: "b" } })).toBe("key");
    expect(kind({ vocabulary: "v", type: "number", computed: { fromField: "a", via: "b" } })).toBe("computed");
    expect(kind({ vocabulary: "v", type: "number" })).toBe("term");
    for (const type of ["number", "integer", "quantity"]) expect(kind({ type })).toBe("number");
    for (const type of ["string", "boolean", "list"]) expect(kind({ type })).toBe("text");
  });

  it("gives each column its field's kind, a folded one included", () => {
    expect(sample([]).map((c) => [c.field, c.kind])).toEqual([
      ["id", "key"], ["label", "text"], ["alias", "text"], ["orphan_printed", "text"], ["note", "text"], ["empty", "text"],
    ]);
  });
});
