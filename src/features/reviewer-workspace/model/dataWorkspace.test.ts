import { describe, expect, it } from "vitest";
import type { Row, SchemaField } from "../types";
import {
  buildDataWorkspaceFieldOptionGroups,
  dataWorkspaceFieldIsVisible,
  dataWorkspaceFieldValue,
  dataWorkspaceRowMatchesField,
} from "./dataWorkspace";

const row: Row = {
  row_index: 0,
  identity: { variant: "DPYD*2A" },
  fields: {
    outcome: "toxicity",
    treatment: "fluorouracil",
    n_events: 4,
    effect_size: 2.1,
    empty_context: null,
    note: "reported subgroup",
  },
  values: {},
  provenance: {},
};

function schemaField(
  name: string,
  identityDimension = false
): SchemaField {
  return {
    name,
    type: "string",
    required: false,
    identity_dimension: identityDimension,
    description: null,
    non_null_count: 1,
    total_count: 1,
    fill_rate: 1,
    papers_populating: 1,
    distinct_values: 1,
  };
}

describe("data workspace", () => {
  it("keeps explicit abstentions visible while ordinary nulls stay hidden", () => {
    const missingnessRow: Row = {
      row_index: 0,
      identity: {},
      fields: { hwe_p_value: null, effect_size: null, n_events: 0 },
      values: {},
      provenance: {
        hwe_p_value: {
          type: "paper",
          extraction_certainty: "abstained",
          reasoning: "The supplement was unavailable.",
          sources: [],
        },
      },
    };
    expect(dataWorkspaceFieldIsVisible(missingnessRow, "hwe_p_value")).toBe(true);
    expect(dataWorkspaceRowMatchesField(missingnessRow, "hwe_p_value")).toBe(true);
    expect(dataWorkspaceFieldIsVisible(missingnessRow, "effect_size")).toBe(false);
    expect(dataWorkspaceFieldIsVisible(missingnessRow, "n_events")).toBe(true);
  });

  it("reads identity values even when they are not duplicated in fields", () => {
    expect(dataWorkspaceFieldValue(row, "variant")).toBe("DPYD*2A");
  });

  it("groups field filters by identity flags", () => {
    const groups = buildDataWorkspaceFieldOptionGroups([
      schemaField("variant", true),
      schemaField("effect_size"),
      schemaField("outcome"),
    ]);
    expect(groups.map((group) => [group.id, group.options.map((o) => o.value)])).toEqual([
      ["key", ["variant"]],
      ["other", ["effect_size", "outcome"]],
    ]);
  });

  it("labels a field qualified by a known entity with that entity", () => {
    const groups = buildDataWorkspaceFieldOptionGroups([schemaField("colour.batch.shade_name")], ["colour.batch"]);
    expect(groups[0]!.options.map((o) => o.label)).toEqual(["colour.batch: shade name"]);
  });
});
