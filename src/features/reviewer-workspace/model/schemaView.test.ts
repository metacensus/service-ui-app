import { describe, expect, it } from "vitest";
import type {
  Manifest,
  SchemaField,
  SchemaSummary,
} from "../types";
import { buildSchemaExplorerModel, spaceSchemaFieldName } from "./schemaView";

function field(name: string): SchemaField {
  return {
    name,
    type: "string",
    required: true,
    identity_dimension: false,
    description: "Extractor-facing instructions that should not be displayed.",
    non_null_count: 1,
    total_count: 1,
    fill_rate: 1,
    papers_populating: 1,
    distinct_values: 1,
  };
}

describe("synthesis field set characterization", () => {
  it("counts fields whose names carry synthesis roles", () => {
    const names = [
      "n_events",
      "percent_events",
      "median",
      "effect_estimate",
      "outcome_id",
      "ci_lower",
      "outcome_raw",
      "study_design",
    ];
    const summary: SchemaSummary = {
      sha256: "sha256:aaaa",
      version: "v006",
      field_count: names.length,
      top_n: 25,
      fields: names.map(field),
    };
    const manifest = {
      schema_version: "v001",
      papers: [],
      identity_dimensions: [],
    } as unknown as Manifest;
    const model = buildSchemaExplorerModel(summary, manifest, 0);

    expect(model.overview.summarizableFieldCount).toBe(6);
  });
});

describe("spaceSchemaFieldName", () => {
  it("swaps underscores for spaces and keeps case", () => {
    expect(spaceSchemaFieldName("entity_locus_type")).toBe(
      "entity locus type"
    );
    expect(spaceSchemaFieldName("_total_n")).toBe("total n");
  });
});
