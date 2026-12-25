import type { Hold, Question } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { claimable } from "./questionTable";

const hold = (userId: string, submitted?: string): Hold => ({ topicId: "t1", questionId: "", userId, held: true, submitted });
const question = (id: string, text: string, category: string, papers: number, holders: Hold[] = []): Question => ({
  topicId: "t1",
  methodologyId: "m1",
  id,
  text,
  category,
  paperIds: Array.from({ length: papers }, (_, i) => `p${i}`),
  holders,
});

const questions = [
  question("q1", "Is measure 10 stated?", "Beta", 2),
  question("q2", "Is measure 2 stated?", "Alpha", 5, [hold("u1")]),
  question("q3", "Is measure 1 stated?", "Gamma", 1, [hold("u2", "2026-01-01T00:00:00Z")]),
  question("q4", "Café measure?", "Alpha", 3),
];
const ids = (qs: readonly Question[]) => qs.map((q) => q.id);

describe("claimable", () => {
  it("includes a question another member holds", () => {
    expect(ids(claimable(questions, "u2"))).toEqual(["q1", "q2", "q4"]);
  });

  it("counts 30 questions, less the member's holds", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      question(`n${i}`, `Question ${i}`, "Alpha", 1, i < 4 ? [hold("u1")] : i < 6 ? [hold("u1", "2026-01-01T00:00:00Z")] : []),
    );
    expect(claimable(many, "u1")).toHaveLength(24);
  });
});
