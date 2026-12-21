import type { PaperRow } from "@/features/papers";
import {
  Prop_Type,
  RunPaper_Outcome,
  Vote_Position,
  type Judgment,
  type PropSigned,
  type ResultSummary,
  type ReviewItem,
  type ReviewSet,
  type Run,
  type RunPaper,
  type VoteSigned,
} from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { extractionSummary, latestRun, questionOf, voteMeters, type ExtractionSummary } from "./index";

const prop = (id: string, type: Prop_Type, recorded = "2026-01-01", paperId?: string): PropSigned => ({
  id,
  authorId: "u1",
  recorded,
  content: { topicId: "t1", type, description: `${id} text`, ...(paperId && { subject: { paperId } }) },
});

const vote = (propId: string, removed?: string): VoteSigned => ({
  recorded: "2026-01-01",
  content: { propId, topicId: "t1", userId: "7", position: Vote_Position.For, explanation: "", citations: [] },
  ...(removed && { removal: { userId: "7", recorded: removed } }),
});

const paper = (id: string) =>
  ({ id, topicId: "t1", publicationId: `pub-${id}`, recorded: "2026-01-01", publication: { id: `pub-${id}`, title: `Paper ${id}` } }) as PaperRow;

describe("questionOf", () => {
  it("finds the topic question among its props", () => {
    expect(questionOf([prop("s1", Prop_Type.Statement), prop("q", Prop_Type.TopicQuestion)])?.id).toBe("q");
  });

  it("takes the newest of several questions, in any order", () => {
    const old = prop("q1", Prop_Type.TopicQuestion, "2026-01-01");
    const latest = prop("q2", Prop_Type.TopicQuestion, "2026-02-01");
    expect(questionOf([old, latest])?.id).toBe("q2");
    expect(questionOf([latest, old])?.id).toBe("q2");
  });

  it("is null for a topic with no question", () => {
    expect(questionOf([prop("s1", Prop_Type.Statement)])).toBeNull();
  });
});

describe("voteMeters", () => {
  const cast = (position: Vote_Position, n: number) =>
    Array.from({ length: n }, () => ({ content: { propId: "s1", position } }) as VoteSigned);

  it("gives one meter per position, each out of the standing votes, and leaves withdrawn votes out", () => {
    const withdrawn = { ...cast(Vote_Position.For, 1)[0], removal: { userId: "u9", recorded: "2026-01-02T00:00:00Z" } };
    const votes = [...cast(Vote_Position.For, 18), ...cast(Vote_Position.Against, 9), ...cast(Vote_Position.Abstain, 4), withdrawn];
    expect(voteMeters(votes)).toEqual([
      { label: "For", value: 18, max: 31, valueText: "18 of 31 votes", tone: "positive" },
      { label: "Against", value: 9, max: 31, valueText: "9 of 31 votes", tone: "problem" },
      { label: "Abstain", value: 4, max: 31, valueText: "4 of 31 votes", tone: "neutral" },
    ]);
  });

  it("gives no meter when no vote stands", () => {
    expect(voteMeters([])).toEqual([]);
  });
});

describe("extractionSummary", () => {
  const runPaper = (paperId: string, outcome: RunPaper_Outcome): RunPaper => ({
    paperId,
    publicationFileId: "",
    inputSha256: "",
    outcome,
    reason: "",
    pins: [],
  });
  const run: Run = {
    id: "r1",
    topicId: "t1",
    userId: "u1",
    name: "run",
    roles: [],
    pins: [],
    frames: [],
    papers: [
      runPaper("p1", RunPaper_Outcome.Extracted),
      runPaper("p2", RunPaper_Outcome.Extracted),
      runPaper("p3", RunPaper_Outcome.Failed),
    ],
  };
  const item = (key: string, kind: string, over: Partial<ReviewItem> = {}) =>
    ({ key, kind, selected: true, mandatory: false, ...over }) as ReviewItem;
  const set = (paperId: string, reviewItems: ReviewItem[]) => ({ id: `set-${paperId}`, paperId, reviewItems }) as ReviewSet;
  const judgment = (itemKey: string, userId = "u1") => ({ id: `${userId}-${itemKey}`, itemKey, userId }) as Judgment;
  const summaryOf = (id: string, rows: number): ResultSummary => ({ id, paperId: "p1", schemaVersion: "v1", rows });
  const results = [summaryOf("res1", 3), summaryOf("res2", 4)];

  const sets = [
    set("p1", [item("a", "alpha"), item("b", "beta", { mandatory: true })]),
    set("p2", [item("c", "alpha", { mandatory: true }), item("d", "alpha", { selected: false, mandatory: true })]),
    set("", [item("w", "wide")]),
  ];

  it("counts papers by outcome and sums the result rows", () => {
    const summary = extractionSummary(run, results, [], []);
    expect([summary.extracted, summary.failed, summary.rows]).toEqual([2, 1, 7]);
  });

  it("counts selected items judged, overall and per paper, the run-wide set included", () => {
    const summary = extractionSummary(run, results, sets, [judgment("a"), judgment("w", "u2"), judgment("d")]);
    expect(summary.overall).toEqual({ judged: 2, total: 4 });
    expect(summary.runWide).toEqual({ judged: 1, total: 1 });
    expect(summary.papers).toEqual([
      { paperId: "p1", overall: { judged: 1, total: 2 } },
      { paperId: "p2", overall: { judged: 0, total: 1 } },
    ]);
  });

  it("gives an extracted paper with no selected items a progress of nothing", () => {
    const summary = extractionSummary(run, results, [set("p1", [item("a", "alpha", { selected: false })])], []);
    expect(summary.papers).toEqual([
      { paperId: "p1", overall: { judged: 0, total: 0 } },
      { paperId: "p2", overall: { judged: 0, total: 0 } },
    ]);
  });
});

describe("latestRun", () => {
  const recorded = (id: string, at: string | undefined) => ({ id, recorded: at }) as unknown as Run;

  it("is the run most recently recorded, the first listed of a tie, and null with none", () => {
    expect(latestRun([recorded("old", "2026-01-01T00:00:00Z"), recorded("new", "2026-03-01T00:00:00Z"), recorded("mid", "2026-02-01T00:00:00Z")])?.id).toBe("new");
    expect(latestRun([recorded("first", "2026-01-01T00:00:00Z"), recorded("second", "2026-01-01T00:00:00Z")])?.id).toBe("first");
    expect(latestRun([])).toBeNull();
  });

  it("passes over a run with no timestamp", () => {
    expect(latestRun([recorded("undated", undefined), recorded("dated", "2026-01-01T00:00:00Z")])?.id).toBe("dated");
  });
});
