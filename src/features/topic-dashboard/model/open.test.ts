import type { PaperRow } from "@/features/papers";
import { Prop_Type, Vote_Position, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import type { ExtractionSummary } from "./index";
import { openLines, type OpenRecords } from "./open";

const prop = (id: string, type: Prop_Type, description: string, paperId?: string, removed = false): PropSigned => ({
  id,
  authorId: "u1",
  recorded: "2026-01-01",
  content: { topicId: "t1", type, description, ...(paperId && { subject: { paperId } }) },
  ...(removed && { removal: { userId: "u1", recorded: "2026-01-02" } }),
});
const vote = (propId: string, removed = false): VoteSigned => ({
  recorded: "2026-01-01",
  content: { propId, topicId: "t1", userId: "7", position: Vote_Position.For, explanation: "", citations: [] },
  ...(removed && { removal: { userId: "7", recorded: "2026-01-02" } }),
});
const paper = (id: string) => ({ id, topicId: "t1", publicationId: `pub-${id}`, recorded: "2026-01-01" }) as PaperRow;
const review = (perPaper: [string, number, number][], runWide: [number, number]): ExtractionSummary =>
  ({
    runWide: { judged: runWide[0], total: runWide[1] },
    papers: perPaper.map(([paperId, judged, total]) => ({ paperId, overall: { judged, total }, byKind: {} })),
  }) as unknown as ExtractionSummary;

const empty: OpenRecords = { props: [], myVotes: [], papers: [], screening: [], review: null };
const summary = (records: OpenRecords) => openLines("t1", records).map(({ key, count, unit, to }) => ({ key, count, unit, to }));

// The same assertions run over topics from two unrelated fields: no line depends on what a topic is about.
describe.each([
  { field: "sleep and memory", claim: "Napping aids recall", rule: "Admit a sleep clinician" },
  { field: "soil and crops", claim: "Cover crops hold nitrogen", rule: "Expel an inactive agronomist" },
])("openLines over a $field topic", ({ claim, rule }) => {
  const busy: OpenRecords = {
    props: [
      prop("s1", Prop_Type.Statement, claim),
      prop("s2", Prop_Type.GuidelineStatement, "A guideline"),
      prop("s3", Prop_Type.Statement, "Already voted"),
      prop("s4", Prop_Type.Statement, "Withdrawn", undefined, true),
      prop("a1", Prop_Type.UserAdmit, rule),
      prop("x1", Prop_Type.UserExpulse, "Expel"),
      prop("q", Prop_Type.TopicQuestion, "The question"),
    ],
    myVotes: [vote("s3"), vote("a1", true)],
    papers: [paper("p1"), paper("p2"), paper("p3")],
    screening: [
      prop("ta1", Prop_Type.PaperScreen, "", "p1"),
      prop("ft1", Prop_Type.PaperEligible, "", "p1"),
      prop("ta2", Prop_Type.PaperScreen, "", "p2"),
      prop("stray", Prop_Type.PaperScreen, "", "gone"),
    ],
    review: review(
      [
        ["p1", 1, 4],
        ["p2", 2, 2],
      ],
      [0, 3]
    ),
  };

  it("counts each line on a busy topic, in the order they are done, and leads each to its page", () => {
    expect(summary({ ...busy, myVotes: [...busy.myVotes, vote("ta2")] })).toEqual([
      { key: "unscreened", count: 1, unit: "paper has no screening proposed", to: "/topics/t1/topic-papers" },
      { key: "screening", count: 2, unit: "screening proposals without your vote", to: "/topics/t1/topic-papers" },
      { key: "statements", count: 2, unit: "statements without your vote", to: "/topics/t1/topic-consensus-statements" },
      { key: "members", count: 2, unit: "admissions and expulsions without your vote", to: "/topics/t1/topic-contributors" },
      { key: "review", count: 6, unit: "review items no member has judged", to: "/topics/t1/topic-review" },
    ]);
  });

  it("lists the members of each line, the record's own text beside it", () => {
    const lines = openLines("t1", busy);
    const entries = (key: string) => lines.find((line) => line.key === key)?.entries;
    expect(entries("statements")?.map((entry) => entry.label)).toEqual([claim, "A guideline"]);
    expect(entries("members")?.map((entry) => entry.label)).toEqual([rule, "Expel"]);
    expect(entries("screening")).toEqual([
      { key: "ta1", label: "Title and abstract:", paperId: "p1", to: "/topics/t1/topic-papers/p1" },
      { key: "ft1", label: "Full text:", paperId: "p1", to: "/topics/t1/topic-papers/p1" },
      { key: "ta2", label: "Title and abstract:", paperId: "p2", to: "/topics/t1/topic-papers/p2" },
    ]);
    expect(entries("unscreened")).toEqual([{ key: "p3", label: "", paperId: "p3", to: "/topics/t1/topic-papers/p3" }]);
    expect(entries("review")).toEqual([
      { key: "p1", label: "3 of 4 unjudged in", paperId: "p1", to: "/topics/t1/topic-review" },
      { key: "run-wide", label: "3 of 3 spanning papers unjudged", to: "/topics/t1/topic-review" },
    ]);
  });

  it("shows only papers on a topic that is only papers", () => {
    expect(summary({ ...empty, papers: [paper("p1"), paper("p2")] })).toEqual([
      { key: "unscreened", count: 2, unit: "papers have no screening proposed", to: "/topics/t1/topic-papers" },
    ]);
  });

  it("shows nothing on a new topic, or when everything is voted and judged", () => {
    expect(openLines("t1", empty)).toEqual([]);
    expect(openLines("t1", { ...empty, props: [prop("s1", Prop_Type.Statement, claim)], myVotes: [vote("s1")], review: review([["p1", 2, 2]], [1, 1]) })).toEqual([]);
  });
});

describe("openLines votes", () => {
  it("counts a withdrawn vote as no vote", () => {
    const props = [prop("s1", Prop_Type.Statement, "a")];
    expect(summary({ ...empty, props, myVotes: [vote("s1", true)] })).toHaveLength(1);
    expect(summary({ ...empty, props, myVotes: [vote("s1")] })).toEqual([]);
  });
});
