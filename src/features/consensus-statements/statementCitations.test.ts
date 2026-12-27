import { describe, expect, it } from "vitest";
import {
  excerptForCitation,
  parseStatementCitation,
} from "./statementCitations";

describe("parseStatementCitation", () => {
  it("accepts a half-open finite range", () => {
    expect(parseStatementCitation({ start: 0, end: 12 })).toEqual({
      start: 0,
      end: 12,
    });
  });

  it("rejects empty, reversed, negative, and non-finite ranges", () => {
    expect(parseStatementCitation({ start: 4, end: 4 })).toBeUndefined();
    expect(parseStatementCitation({ start: 2, end: 1 })).toBeUndefined();
    expect(parseStatementCitation({ start: -1, end: 3 })).toBeUndefined();
    expect(parseStatementCitation({ start: 0.5, end: 3 })).toBeUndefined();
    expect(
      parseStatementCitation({ start: Number.NaN, end: 3 })
    ).toBeUndefined();
    expect(
      parseStatementCitation({ start: 0, end: Number.POSITIVE_INFINITY })
    ).toBeUndefined();
  });
});

describe("excerptForCitation", () => {
  it("slices the half-open range", () => {
    expect(
      excerptForCitation({
        statement: "DPYD testing should",
        citation: { start: 0, end: 4 },
      })
    ).toBe("DPYD");
  });
});
