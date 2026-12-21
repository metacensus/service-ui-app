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
import { dashboardStatements, extractionSummary, heatCellTone, questionOf, voteMeters, type ExtractionSummary } from "./index";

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

describe("dashboardStatements", () => {
  it("previews up to three statements, oldest first, skipping the question", () => {
    const rows = [
      prop("q", Prop_Type.TopicQuestion, "2026-01-01"),
      prop("s4", Prop_Type.Statement, "2026-01-05"),
      prop("s2", Prop_Type.Statement, "2026-01-03"),
      prop("s1", Prop_Type.Statement, "2026-01-02"),
      prop("s3", Prop_Type.Statement, "2026-01-04"),
    ];
    expect(dashboardStatements(rows).map((p) => p.id)).toEqual(["s1", "s2", "s3"]);
  });

  it("is empty for a topic with a question and no statements", () => {
    expect(dashboardStatements([prop("q", Prop_Type.TopicQuestion)])).toEqual([]);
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

  it("counts selected items judged, overall, per paper and per kind, the run-wide set included", () => {
    const summary = extractionSummary(run, results, sets, [judgment("a"), judgment("w", "u2"), judgment("d")]);
    expect(summary.overall).toEqual({ judged: 2, total: 4 });
    expect(summary.runWide).toEqual({ judged: 1, total: 1 });
    expect(summary.kinds).toEqual(["alpha", "beta", "wide"]);
    expect(summary.byKind).toEqual({
      alpha: { judged: 1, total: 2 },
      beta: { judged: 0, total: 1 },
      wide: { judged: 1, total: 1 },
    });
    expect(summary.papers).toEqual([
      { paperId: "p1", overall: { judged: 1, total: 2 }, byKind: { alpha: { judged: 1, total: 1 }, beta: { judged: 0, total: 1 } } },
      { paperId: "p2", overall: { judged: 0, total: 1 }, byKind: { alpha: { judged: 0, total: 1 } } },
    ]);
    expect(summary.papersJudged).toBe(0);
  });

  it("counts a paper judged once all its selected items are", () => {
    const summary = extractionSummary(run, results, sets, [judgment("c")]);
    expect(summary.papersJudged).toBe(1);
  });

  it("counts an extracted paper with no selected items as judged", () => {
    const summary = extractionSummary(run, results, [set("p1", [item("a", "alpha", { selected: false })])], []);
    expect(summary.papersJudged).toBe(2);
  });

  it("counts mandatory items judged of all of them, selected or not", () => {
    expect(extractionSummary(run, results, sets, [judgment("b")]).mandatory).toEqual({ judged: 1, total: 3 });
    expect(extractionSummary(run, results, sets, ["b", "c", "d"].map((key) => judgment(key))).mandatory).toEqual({ judged: 3, total: 3 });
  });

  it("counts no mandatory item as a total of 0", () => {
    expect(extractionSummary(run, results, [set("p1", [item("a", "alpha")])], [judgment("a")]).mandatory).toEqual({ judged: 0, total: 0 });
  });
});

describe("heatCellTone", () => {
  it("bands a cell by its share judged", () => {
    expect(heatCellTone({ judged: 0, total: 0 })).toBe("none");
    expect(heatCellTone({ judged: 0, total: 4 })).toBe("open");
    expect(heatCellTone({ judged: 1, total: 4 })).toBe("started");
    expect(heatCellTone({ judged: 2, total: 4 })).toBe("most");
    expect(heatCellTone({ judged: 4, total: 4 })).toBe("done");
  });
});
