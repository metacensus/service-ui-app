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
import { actionItems, dashboardStatements, extractionSummary, heatCellTone, questionOf, voteMeters, type ExtractionSummary } from "./model";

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

  it("is null for a topic with no question", () => {
    expect(questionOf([prop("s1", Prop_Type.Statement)])).toBeNull();
  });
});

describe("actionItems", () => {
  const props = [prop("q", Prop_Type.TopicQuestion), prop("s1", Prop_Type.Statement), prop("s2", Prop_Type.Statement)];
  const papers = [paper("p1"), paper("p2")];
  const screening = [
    prop("ta1", Prop_Type.PaperScreen, "2026-01-01", "p1"),
    prop("ft1", Prop_Type.PaperEligible, "2026-01-01", "p1"),
    prop("ta2", Prop_Type.PaperScreen, "2026-01-01", "p2"),
    prop("stray", Prop_Type.PaperScreen, "2026-01-01", "gone"),
  ];

  it("lists statements and screenings without my vote, each screening linking to its paper", () => {
    expect(actionItems("t1", props, [vote("s1"), vote("ta2")], papers, screening)).toEqual([
      {
        category: "Vote on consensus statements",
        items: [{ kind: "Statement", id: "s2", label: "s2 text", to: "/topics/t1/topic-consensus-statements" }],
      },
      {
        category: "Screen papers",
        items: [
          { kind: "Paper", id: "ta1", label: "Title and abstract: Paper p1", to: "/topics/t1/topic-papers/p1" },
          { kind: "Paper", id: "ft1", label: "Full text: Paper p1", to: "/topics/t1/topic-papers/p1" },
        ],
      },
    ]);
  });

  it("counts a removed vote as no vote", () => {
    const [statements] = actionItems("t1", props, [vote("s1", "2026-01-02"), vote("s2")], [], []);
    expect(statements.items.map((item) => item.id)).toEqual(["s1"]);
  });

  it("leaves out a category with nothing in it", () => {
    expect(actionItems("t1", props, [vote("s1"), vote("s2")], [], [])).toEqual([]);
  });

  const progress = (judged: number, total: number) => ({ judged, total });
  const review = (runWide: ReturnType<typeof progress>, perPaper: [string, ReturnType<typeof progress>][]) =>
    ({ runWide, papers: perPaper.map(([paperId, p]) => ({ paperId, overall: p, byKind: {} })) }) as unknown as ExtractionSummary;

  it("lists each extracted paper with unjudged review items, and the run-wide set's, leading to review", () => {
    const groups = actionItems("t1", props, [vote("s1"), vote("s2")], papers, [], review(progress(0, 3), [
      ["p1", progress(1, 4)],
      ["p2", progress(2, 2)],
    ]));
    expect(groups).toEqual([
      {
        category: "Review data extractions",
        items: [
          { kind: "Paper", id: "p1", label: "Paper p1: 3 of 4 items unjudged", to: "/topics/t1/topic-review" },
          { kind: "Run", id: "run-wide", label: "Items spanning papers: 3 of 3 items unjudged", to: "/topics/t1/topic-review" },
        ],
      },
    ]);
  });

  it("closes a paper's title that ends in a period with the colon, not both", () => {
    const dotted = { ...papers[0], publication: { ...papers[0].publication, title: "A trial." } } as PaperRow;
    const [group] = actionItems("t1", props, [vote("s1"), vote("s2")], [dotted], [], review(progress(0, 3), [["p1", progress(1, 4)]]));
    expect(group.items[0].label).toBe("A trial: 3 of 4 items unjudged");
  });

  it("lists no review item with no run, or with every selected item judged", () => {
    expect(actionItems("t1", props, [vote("s1"), vote("s2")], papers, [], null)).toEqual([]);
    expect(actionItems("t1", props, [vote("s1"), vote("s2")], papers, [], review(progress(2, 2), [["p1", progress(3, 3)]]))).toEqual([]);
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
