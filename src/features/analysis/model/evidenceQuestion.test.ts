import type { Question } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { hold, question } from "@/test/questions";
import { openQuestions, withheldPapers, withheldReason } from "./evidenceQuestion";

const ids = (m: Map<string, Question[]>) => Object.fromEntries([...m].map(([p, qs]) => [p, qs.map((q) => q.id)]));

describe("withheldPapers", () => {
  it("withholds a question's papers from a holder until every holder has submitted", () => {
    const before = [question("q1", ["a", "b"], [hold("u1", "2026-01-01T00:00:00Z"), hold("u2")])];
    expect(ids(withheldPapers(before, "u1"))).toEqual({ a: ["q1"], b: ["q1"] });
    expect(ids(withheldPapers(before, "u2"))).toEqual({ a: ["q1"], b: ["q1"] });
    const after = [question("q1", ["a", "b"], [hold("u1", "2026-01-01T00:00:00Z"), hold("u2", "2026-01-02T00:00:00Z")])];
    expect(withheldPapers(after, "u1").size).toBe(0);
  });

  it("does not wait on a holder who has left", () => {
    const qs = [question("q1", ["a"], [hold("u1", "2026-01-01T00:00:00Z"), hold("u2", undefined, false)])];
    expect(withheldPapers(qs, "u1").size).toBe(0);
  });

  it("withholds nothing from a member who holds nothing, or before anyone holds", () => {
    const qs = [question("q1", ["a"], [hold("u1")]), question("q2", ["b"], [])];
    expect(withheldPapers(qs, "u3").size).toBe(0);
    expect(withheldPapers(qs, undefined).size).toBe(0);
    expect(withheldPapers(qs, "u1").has("b")).toBe(false);
  });

  it("lists every open question that rests on a shared paper, in order", () => {
    const qs = [question("q1", ["a"], [hold("u1")]), question("q2", ["a", "b"], [hold("u1")]), question("q3", ["a"], [hold("u2")])];
    expect(ids(withheldPapers(qs, "u1"))).toEqual({ a: ["q1", "q2"], b: ["q2"] });
  });
});

describe("withheldReason", () => {
  it("names each open question by its text", () => {
    const qs = [question("q1", [], []), question("q2", [], [])];
    expect(withheldReason(qs)).toBe("Hidden until every holder of \u201cQuestion q1?\u201d and \u201cQuestion q2?\u201d has submitted.");
  });
});

describe("openQuestions", () => {
  it("lists each question once, though it withholds several papers", () => {
    const qs = [question("q1", ["a", "b"], [hold("u1")]), question("q2", ["b"], [hold("u1")])];
    expect(openQuestions(withheldPapers(qs, "u1")).map((q) => q.id)).toEqual(["q1", "q2"]);
    expect(openQuestions(new Map())).toEqual([]);
  });
});
