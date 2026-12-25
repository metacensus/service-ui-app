import { ApiError, Prop_Type, Vote_Position, type VoteSigned } from "@metacensus/library-api";
import type { Prop } from "../../../../types/Prop";
import { describe, expect, it } from "vitest";
import { byPaper, latestScreening, nextScreening, NOT_PROPOSED, outcomeOf, proposalLine, screeningRefusal, tallyLine } from "./screening";

const prop = (id: string, type: Prop_Type, paperId?: string, recorded?: string): Prop => ({
  id,
  recorded,
  authorId: "u1",
  content: { topicId: "t1", type, description: "", ...(paperId && { subject: { paperId } }) },
});

const vote = (propId: string, position: Vote_Position): VoteSigned => ({
  content: { topicId: "t1", propId, userId: "u1", position, explanation: "", citations: [] },
});

describe("latestScreening", () => {
  it("is the screening prop recorded last, whichever type it is", () => {
    const screen = prop("a", Prop_Type.PaperScreen, "p1", "2026-03-02T00:00:00Z");
    const eligible = prop("b", Prop_Type.PaperEligible, "p1", "2026-03-01T00:00:00Z");

    expect(latestScreening([eligible, screen])).toBe(screen);
    expect(latestScreening([prop("c", Prop_Type.PaperExtractionComplete, "p1", "2026-03-03T00:00:00Z")])).toBeUndefined();
    expect(latestScreening([])).toBeUndefined();
  });
});

describe("proposalLine", () => {
  it("says what the prop proposes, or that none is proposed", () => {
    expect(proposalLine(prop("a", Prop_Type.PaperEligible))).toBe("Full text proposed");
    expect(proposalLine(undefined)).toBe("No screening proposed");
  });
});

describe("byPaper", () => {
  it("groups props by the paper they are about, and drops props about none", () => {
    const papers = byPaper([
      prop("a", Prop_Type.PaperScreen, "p1"),
      prop("b", Prop_Type.PaperEligible, "p1"),
      prop("c", Prop_Type.PaperScreen, "p2"),
      prop("d", Prop_Type.PaperScreen),
    ]);

    expect([...papers].map(([paperId, props]) => [paperId, props.map(({ id }) => id)])).toEqual([
      ["p1", ["a", "b"]],
      ["p2", ["c"]],
    ]);
  });
});

describe("tallyLine", () => {
  it("counts one prop's votes by each position taken", () => {
    const votes = [
      vote("a", Vote_Position.For),
      vote("a", Vote_Position.For),
      vote("a", Vote_Position.Abstain),
      vote("b", Vote_Position.Against),
    ];

    expect(tallyLine(votes, "a")).toBe("2 for · 1 abstain");
    expect(tallyLine(votes, "c")).toBe("no votes");
  });
});

describe("screeningRefusal", () => {
  it("says a 422 means the paper is not the topic's, and has no words for any other failure", () => {
    expect(screeningRefusal(new ApiError("POST", "/topic/t1/prop", 422, ""))).toBe("This paper isn't part of this topic.");
    expect(screeningRefusal(new Error("offline"))).toBeUndefined();
  });
});

describe("outcomeOf", () => {
  const members = [{ id: "u1" }, { id: "u2" }, { id: "u3" }];
  const cast = (propId: string, userId: string, position: Vote_Position): VoteSigned => ({
    content: { topicId: "t1", propId, userId, position, explanation: "", citations: [] },
  });

  it("names the stage, its majority and the counts, and never says passed", () => {
    const screen = prop("a", Prop_Type.PaperScreen, "p1", "2026-03-01T00:00:00Z");
    const eligible = prop("b", Prop_Type.PaperEligible, "p1", "2026-03-02T00:00:00Z");
    const votes = [
      cast("a", "u1", Vote_Position.For),
      cast("a", "u2", Vote_Position.For),
      cast("b", "u1", Vote_Position.For),
      cast("b", "u2", Vote_Position.Against),
      cast("b", "u3", Vote_Position.Against),
    ];

    expect(outcomeOf(screen, votes, members)).toEqual({ state: "Title and abstract: passing", line: "Title and abstract: passing (2–0)" });
    expect(outcomeOf(eligible, votes, members)).toEqual({ state: "Full text: failing", line: "Full text: failing (1–2)" });
    expect(outcomeOf(eligible, [], members)).toEqual({ state: "Full text: open", line: "Full text: open (0–0)" });
    expect(outcomeOf(undefined, votes, members)).toEqual({ state: NOT_PROPOSED, line: NOT_PROPOSED });
  });
});

describe("nextScreening", () => {
  const members = [{ id: "u1" }];
  const votes = (propId: string, position: Vote_Position): VoteSigned[] => [
    { content: { topicId: "t1", propId, userId: "u1", position, explanation: "", citations: [] } },
  ];

  it("is the stage after the latest passing one, and the first while none is", () => {
    const screen = prop("a", Prop_Type.PaperScreen, "p1", "2026-03-01T00:00:00Z");

    expect(nextScreening([], [], members)).toBe(Prop_Type.PaperScreen);
    expect(nextScreening([screen], [], members)).toBe(Prop_Type.PaperScreen);
    expect(nextScreening([screen], votes("a", Vote_Position.Against), members)).toBe(Prop_Type.PaperScreen);
    expect(nextScreening([screen], votes("a", Vote_Position.For), members)).toBe(Prop_Type.PaperEligible);
  });

  it("stays on the last stage once it passes", () => {
    const eligible = prop("b", Prop_Type.PaperEligible, "p1", "2026-03-02T00:00:00Z");

    expect(nextScreening([eligible], votes("b", Vote_Position.For), members)).toBe(Prop_Type.PaperEligible);
  });
});
