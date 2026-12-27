import type { Hold, Question } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { addressed, claimable, INITIAL_TABLE, type QuestionTableState } from "./questionTable";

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

describe("addressed", () => {
  const people = [
    { id: "u1", name: "Ada" },
    { id: "u2", name: "Bo" },
  ];
  const by = (change: Partial<QuestionTableState>) => ids(addressed(questions, people, { ...INITIAL_TABLE, ...change }));

  it("passes every question with nothing in the address", () => {
    expect(by({})).toEqual(["q1", "q2", "q3", "q4"]);
  });

  it("searches text, category and holder names, ignoring case and accents", () => {
    expect(by({ q: "CAFE" })).toEqual(["q4"]);
    expect(by({ q: "gamma" })).toEqual(["q3"]);
    expect(by({ q: "ádA" })).toEqual(["q2"]);
  });

  it("searches the status label and the reference count, as the table's search does", () => {
    expect(by({ q: "held" })).toEqual(["q2"]);
    expect(by({ q: "2" })).toEqual(["q1", "q2"]);
  });

  it("takes either of a facet's values, and both facets together", () => {
    expect(by({ category: ["Alpha", "Gamma"] })).toEqual(["q2", "q3", "q4"]);
    expect(by({ category: ["Alpha", "Gamma"], state: ["unclaimed"] })).toEqual(["q4"]);
  });
});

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
