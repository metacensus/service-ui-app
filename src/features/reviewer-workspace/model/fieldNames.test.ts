import { describe, expect, it } from "vitest";
import { summaryFieldName } from "./fieldNames";

describe("summaryFieldName", () => {
  it("reads a bare name as the field alone", () => {
    expect(summaryFieldName("shade_name")).toBe("shade name");
  });

  it("names a qualified field with its entity, the bare field after it", () => {
    expect(summaryFieldName("colour_batch.shade_name")).toBe("colour batch: shade name");
  });

  it("splits at the known entity, so an entity name holding a dot still splits", () => {
    expect(summaryFieldName("colour.batch.shade", ["colour.batch", "colour"])).toBe("colour.batch: shade");
  });

  it("trims an entity name's edge underscores, as the library names an entity", () => {
    expect(summaryFieldName("_colour_batch_.shade", ["_colour_batch_"])).toBe("colour batch: shade");
  });
});
