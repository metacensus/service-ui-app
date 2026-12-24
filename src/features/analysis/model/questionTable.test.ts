import type { Hold, Question } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import {
  claimable,
  facetCounts,
  INITIAL_TABLE,
  matches,
  pageOf,
  shownQuestions,
  type QuestionTableState,
} from "./questionTable";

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

const people = [
  { id: "u1", name: "Ada" },
  { id: "u2", name: "Bo" },
];
const questions = [
  question("q1", "Is measure 10 stated?", "Beta", 2),
  question("q2", "Is measure 2 stated?", "Alpha", 5, [hold("u1")]),
  question("q3", "Is measure 1 stated?", "Gamma", 1, [hold("u2", "2026-01-01T00:00:00Z")]),
  question("q4", "Café measure?", "Alpha", 3),
];
const table = (change: Partial<QuestionTableState>): QuestionTableState => ({ ...INITIAL_TABLE, ...change });
const ids = (qs: readonly Question[]) => qs.map((q) => q.id);

describe("matches", () => {
  it("ignores case and accents across text, category and holder name", () => {
    expect(matches(questions[3]!, people, "CAFE")).toBe(true);
    expect(matches(questions[1]!, people, "alpha")).toBe(true);
    expect(matches(questions[1]!, people, "ádA")).toBe(true);
    expect(matches(questions[1]!, people, "Bo")).toBe(false);
  });

  it("does not match the reference count", () => {
    expect(matches(questions[1]!, people, "5")).toBe(false);
  });
});

describe("shownQuestions", () => {
  it("keeps the topic's order without a sort", () => {
    expect(ids(shownQuestions(questions, people, INITIAL_TABLE))).toEqual(["q1", "q2", "q3", "q4"]);
  });

  it("takes either of a facet's values and both facets together", () => {
    expect(ids(shownQuestions(questions, people, table({ category: ["Alpha", "Gamma"] })))).toEqual(["q2", "q3", "q4"]);
    expect(ids(shownQuestions(questions, people, table({ category: ["Alpha", "Gamma"], state: ["unclaimed"] })))).toEqual(["q4"]);
  });

  it("sorts each column, ascending and descending", () => {
    const by = (column: string, direction: "ascending" | "descending") =>
      ids(shownQuestions(questions, people, table({ sort: { column, direction } })));
    expect(by("category", "ascending")).toEqual(["q1", "q2", "q4", "q3"]);
    expect(by("state", "ascending")).toEqual(["q1", "q4", "q2", "q3"]);
    expect(by("papers", "ascending")).toEqual(["q3", "q1", "q4", "q2"]);
    expect(by("text", "ascending")).toEqual(["q4", "q3", "q2", "q1"]);
    expect(by("papers", "descending")).toEqual(["q2", "q4", "q1", "q3"]);
  });
});

describe("pageOf", () => {
  it("slices a page and clamps one past the last", () => {
    const shown = shownQuestions(questions, people, INITIAL_TABLE);
    expect(ids(pageOf(shown, table({ pageSize: 3, page: 1 })).rows)).toEqual(["q4"]);
    expect(pageOf(shown, table({ pageSize: 3, page: 9 })).page).toBe(1);
  });
});

describe("facetCounts", () => {
  it("leaves out its own facet, and names a state by its label", () => {
    const s = table({ category: ["Alpha"], state: ["held"] });
    expect(facetCounts(questions, people, s, "category")).toEqual({ Alpha: 1 });
    expect(facetCounts(questions, people, s, "state")).toEqual({ Held: 1, Unclaimed: 1 });
  });
});

describe("claimable", () => {
  it("includes a question another member holds", () => {
    expect(ids(claimable(questions, "u2"))).toEqual(["q1", "q2", "q4"]);
  });

  it("counts every page of 30 questions, less the member's holds", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      question(`n${i}`, `Question ${i}`, "Alpha", 1, i < 4 ? [hold("u1")] : i < 6 ? [hold("u1", "2026-01-01T00:00:00Z")] : []),
    );
    const shown = shownQuestions(many, people, table({ pageSize: 10 }));
    expect(pageOf(shown, table({ pageSize: 10 })).rows).toHaveLength(10);
    expect(claimable(shown, "u1")).toHaveLength(24);
  });
});
