import { describe, expect, it } from "vitest";
import { spaceSchemaFieldName } from "./schemaView";

describe("spaceSchemaFieldName", () => {
  it("swaps underscores for spaces and keeps case", () => {
    expect(spaceSchemaFieldName("entity_locus_type")).toBe(
      "entity locus type"
    );
    expect(spaceSchemaFieldName("_total_n")).toBe("total n");
  });
});
