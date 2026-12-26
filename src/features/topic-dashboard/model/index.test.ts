import {
  Prop_Type,
  RunPaper_Outcome,
  Vote_Position,
  type Judgment,
  type Member,
  type PropSigned,
  type ResultSummary,
  type ReviewItem,
  type ReviewSet,
  type Run,
  type RunPaper,
  type VoteSigned,
} from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { questionOf, resultRows, reviewProgress, voteMeters } from "./index";

const prop = (id: string, type: Prop_Type, recorded = "2026-01-01", paperId?: string): PropSigned => ({
  id,
  authorId: "u1",
  recorded,
  content: { topicId: "t1", type, description: `${id} text`, ...(paperId && { subject: { paperId } }) },
});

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
  const statement = { id: "s1", recorded: "2026-01-10T00:00:00Z", content: { type: Prop_Type.Statement } } as PropSigned;
  const members = ["u1", "u2", "u3", "u4", "u5"].map((id) => ({ id, joined: "2026-01-01T00:00:00Z" }) as Member);
  const cast = (userId: string, position: Vote_Position, extra: Partial<VoteSigned> = {}) =>
    ({ recorded: "2026-01-11T00:00:00Z", content: { propId: "s1", userId, position }, ...extra }) as VoteSigned;

  it("gives each position out of the members who could vote, as the dashboard counts them", () => {
    const withdrawn = cast("u4", Vote_Position.For, { removal: { userId: "u4", recorded: "2026-01-12T00:00:00Z" } });
    const outsider = cast("u9", Vote_Position.For);
    const votes = [cast("u1", Vote_Position.For), cast("u2", Vote_Position.Against), cast("u3", Vote_Position.Abstain), withdrawn, outsider];
    expect(voteMeters(statement, votes, members)).toEqual({
      meters: [
        { label: "For", value: 1, max: 5, valueText: "1 of 5 members", tone: "positive" },
        { label: "Against", value: 1, max: 5, valueText: "1 of 5 members", tone: "problem" },
        { label: "Abstain", value: 1, max: 5, valueText: "1 of 5 members", tone: "neutral" },
      ],
    });
  });

  it("says why there is no meter when no member's vote stands", () => {
    expect(voteMeters(statement, [], members)).toEqual({ empty: "No votes cast yet." });
    expect(voteMeters(statement, [cast("u9", Vote_Position.For)], members)).toEqual({ empty: "No member has voted yet." });
    const elsewhere = { recorded: "2026-01-11T00:00:00Z", content: { propId: "s2", userId: "u1", position: Vote_Position.For } } as VoteSigned;
    expect(voteMeters(statement, [elsewhere], members)).toEqual({ empty: "No votes cast yet." });
  });
});

describe("the run's extraction", () => {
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

  it("sums the result rows", () => {
    expect(resultRows(results)).toBe(7);
  });

  it("counts selected items judged, overall and per paper, the run-wide set included", () => {
    const summary = reviewProgress(run, sets, [judgment("a"), judgment("w", "u2"), judgment("d")]);
    expect(summary.overall).toEqual({ judged: 2, total: 4 });
    expect(summary.runWide).toEqual({ judged: 1, total: 1 });
    expect(summary.papers).toEqual([
      { paperId: "p1", overall: { judged: 1, total: 2 } },
      { paperId: "p2", overall: { judged: 0, total: 1 } },
    ]);
  });

  it("gives an extracted paper with no selected items a progress of nothing", () => {
    const summary = reviewProgress(run, [set("p1", [item("a", "alpha", { selected: false })])], []);
    expect(summary.papers).toEqual([
      { paperId: "p1", overall: { judged: 0, total: 0 } },
      { paperId: "p2", overall: { judged: 0, total: 0 } },
    ]);
  });
});
