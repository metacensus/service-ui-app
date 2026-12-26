import { describe, expect, it } from "vitest";
import { methodology } from "./fixtures";
import { papersDone, papersLeft } from "./progress";
import { paperCriteria } from "./review";
import type { Answer } from "@metacensus/library-api";

const answer = (paperId: string, criterionId: string, userId = "u1"): Answer => ({
  topicId: "t1",
  questionId: "q1",
  paperId,
  criterionId,
  userId,
  value: "yes",
  reason: "As read.",
  anchors: [],
});

const whole = (paperId: string, userId = "u1") =>
  paperCriteria(methodology).map(({ criterion }) => answer(paperId, criterion.criterionId, userId));

const q = (answers: Answer[], paperIds = ["a", "b"]) => ({ paperIds, methodology, answers });

describe("papersDone", () => {
  it("counts the papers the member has answered whole, by their own answers", () => {
    expect(papersDone(q([]), "u1")).toBe(0);
    expect(papersDone(q(whole("a")), "u1")).toBe(1);
    expect(papersDone(q([...whole("a"), ...whole("b")]), "u1")).toBe(2);
    expect(papersDone(q(whole("a", "u2")), "u1")).toBe(0);
  });
});

describe("papersLeft", () => {
  it("sums the papers still to answer across questions", () => {
    expect(papersLeft([q([]), q(whole("a"), ["a", "b", "c"])], "u1")).toBe(2 + 2);
    expect(papersLeft([], "u1")).toBe(0);
  });
});
