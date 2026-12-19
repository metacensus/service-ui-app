import { describe, expect, it } from "vitest";
import { Vote_Position, type Vote, type VoteSigned } from "@metacensus/library-api";
import {
  citationsFromVotes,
  excerptForCitation,
  parseStatementCitation,
} from "./statementCitations";

const vote = (
  citations: Vote["citations"],
  position = Vote_Position.Against
): VoteSigned => ({
  content: { position, explanation: "obj", topicId: "topic:1", userId: "1", propId: "1", citations },
});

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

describe("citationsFromVotes", () => {
  it("keeps citations that start at index 0", () => {
    expect(citationsFromVotes([vote([{ start: 0, end: 12 }])])).toEqual([
      { start: 0, end: 12 },
    ]);
  });

  it("ignores empty and invalid spans", () => {
    expect(
      citationsFromVotes([
        vote([{ start: 4, end: 4 }]),
        vote([{ start: 2, end: 1 }]),
        vote([]),
      ])
    ).toEqual([]);
  });

  it("flattens the citations of For, Against and Abstain votes", () => {
    expect(
      citationsFromVotes([
        vote([{ start: 0, end: 3 }], Vote_Position.For),
        vote([{ start: 10, end: 15 }]),
        vote([{ start: 4, end: 8 }], Vote_Position.Abstain),
      ])
    ).toEqual([
      { start: 0, end: 3 },
      { start: 10, end: 15 },
      { start: 4, end: 8 },
    ]);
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
