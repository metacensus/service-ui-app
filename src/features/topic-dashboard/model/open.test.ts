import type { PaperRow } from "@/features/papers";
import { Prop_Type, Vote_Position, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import type { ReviewProgress } from "./index";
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
const review = (perPaper: [string, number, number][], runWide: [number, number]): ReviewProgress =>
  ({
    runWide: { judged: runWide[0], total: runWide[1] },
    papers: perPaper.map(([paperId, judged, total]) => ({ paperId, overall: { judged, total } })),
  }) as unknown as ReviewProgress;

const empty: OpenRecords = { props: [], myVotes: [], papers: [], screening: [], review: null };
const summary = (records: OpenRecords) => openLines("t1", records).map(({ key, count, unit, to }) => ({ key, count, unit, to }));

type Line = { key: string; count: number; unit: string; to: string };
type Topic = { records: OpenRecords; lines: Line[]; statements: string[]; members: string[]; screening: string[]; unscreened: string[]; review: string[] };

const page = (name: string) => `/topics/t1/${name}`;

// Two topics in unrelated fields that differ in shape: counts, which kinds of proposition wait, papers and review progress. One set of assertions holds for both.
const topics: Record<string, Topic> = {
  "sleep and memory": {
    records: {
      props: [
        prop("s1", Prop_Type.Statement, "Napping aids recall"),
        prop("s2", Prop_Type.GuidelineStatement, "A guideline"),
        prop("s3", Prop_Type.Statement, "Already voted"),
        prop("s4", Prop_Type.Statement, "Withdrawn", undefined, true),
        prop("a1", Prop_Type.UserAdmit, "Admit a sleep clinician"),
        prop("x1", Prop_Type.UserExpulse, "Expel"),
        prop("q", Prop_Type.TopicQuestion, "The question"),
      ],
      myVotes: [vote("s3"), vote("a1", true), vote("ta2")],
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
    },
    lines: [
      { key: "unscreened", count: 1, unit: "paper has no screening proposed", to: page("topic-papers") },
      { key: "screening", count: 2, unit: "screening proposals without your vote", to: page("topic-papers") },
      { key: "statements", count: 2, unit: "statements without your vote", to: page("topic-consensus-statements") },
      { key: "members", count: 2, unit: "admissions and expulsions without your vote", to: page("topic-contributors") },
      { key: "review", count: 6, unit: "review items no member has judged", to: page("topic-review") },
    ],
    statements: ["Napping aids recall", "A guideline"],
    members: ["Admit a sleep clinician", "Expel"],
    screening: ["ta1", "ft1"],
    unscreened: ["p3"],
    review: ["3 of 4 unjudged in", "3 of 3 spanning papers unjudged"],
  },
  "soil and crops": {
    records: {
      props: [
        prop("s1", Prop_Type.Statement, "Cover crops hold nitrogen"),
        prop("s2", Prop_Type.Statement, ""),
        prop("x1", Prop_Type.UserExpulse, "Expel an inactive agronomist"),
        prop("t1", Prop_Type.TopicChange, "A change"),
      ],
      myVotes: [vote("s2"), vote("ta1")],
      papers: [paper("p1"), paper("p2")],
      screening: [prop("ta1", Prop_Type.PaperScreen, "", "p1")],
      review: review([["p1", 1, 2]], [1, 1]),
    },
    lines: [
      { key: "unscreened", count: 1, unit: "paper has no screening proposed", to: page("topic-papers") },
      { key: "statements", count: 1, unit: "statement without your vote", to: page("topic-consensus-statements") },
      { key: "members", count: 1, unit: "admission or expulsion without your vote", to: page("topic-contributors") },
      { key: "review", count: 1, unit: "review item no member has judged", to: page("topic-review") },
    ],
    statements: ["Cover crops hold nitrogen"],
    members: ["Expel an inactive agronomist"],
    screening: [],
    unscreened: ["p2"],
    review: ["1 of 2 unjudged in"],
  },
};

describe.each(Object.keys(topics))("openLines over a %s topic", (field) => {
  const topic = topics[field]!;
  const lines = openLines("t1", topic.records);
  const entries = (key: string) => lines.find((line) => line.key === key)?.entries ?? [];

  it("counts each line, in the order they are done, and leads each to its page", () => {
    expect(summary(topic.records)).toEqual(topic.lines);
  });

  it("states a unit that agrees with its count", () => {
    for (const line of lines) expect(line.unit).toMatch(line.count === 1 ? /^(\w+ )?(paper has|proposal|statement|admission or expulsion|item) / : /^(\w+ )?(papers have|proposals|statements|admissions and expulsions|items) /);
  });

  it("lists the members of each line, the record's own text beside it", () => {
    expect(entries("statements").map((entry) => entry.label)).toEqual(topic.statements);
    expect(entries("members").map((entry) => entry.label)).toEqual(topic.members);
    for (const entry of entries("statements")) expect(entry.to).toBe(page("topic-consensus-statements"));
    for (const entry of entries("members")) expect(entry.to).toBe(page("topic-contributors"));
    for (const line of lines.filter((line) => line.key !== "review")) expect(line.entries).toHaveLength(line.count);
    expect(entries("screening").map((entry) => entry.key)).toEqual(topic.screening);
    expect(entries("unscreened").map((entry) => [entry.key, entry.paperId, entry.to])).toEqual(topic.unscreened.map((id) => [id, id, page(`topic-papers/${id}`)]));
    expect(entries("review").map((entry) => entry.label)).toEqual(topic.review);
    for (const entry of entries("screening")) expect(entry.to).toMatch(/\/topic-papers\/p\d$/);
  });
});

describe("openLines of other shapes", () => {
  it("shows only papers on a topic that is only papers", () => {
    expect(summary({ ...empty, papers: [paper("p1"), paper("p2")] })).toEqual([
      { key: "unscreened", count: 2, unit: "papers have no screening proposed", to: "/topics/t1/topic-papers" },
    ]);
  });

  it("shows nothing on a new topic, or when everything is voted and judged", () => {
    expect(openLines("t1", empty)).toEqual([]);
    expect(openLines("t1", { ...empty, props: [prop("s1", Prop_Type.Statement, "claim")], myVotes: [vote("s1")], review: review([["p1", 2, 2]], [1, 1]) })).toEqual([]);
  });

  it("reads a stated label for an entry whose record has no text", () => {
    const lines = openLines("t1", { ...empty, props: [prop("s1", Prop_Type.Statement, ""), prop("a1", Prop_Type.UserAdmit, "")] });
    expect(lines.flatMap((line) => line.entries.map((entry) => entry.label))).toEqual(["Statement with no text", "Proposal with no text"]);
  });
});

describe("openLines over reads that have not all arrived", () => {
  const topic = topics[Object.keys(topics)[0]!]!;
  const keys = (records: Partial<typeof topic.records>) => openLines("t1", records).map((line) => line.key);

  it("leaves out each line that needs a read it lacks, and no other", () => {
    const { papers: _papers, ...withoutPapers } = topic.records;
    expect(keys(topic.records)).toEqual(expect.arrayContaining(["unscreened", "statements"]));
    expect(keys(withoutPapers)).not.toContain("unscreened");
    expect(keys(withoutPapers)).not.toContain("screening");
    expect(keys(withoutPapers)).toEqual(expect.arrayContaining(keys(topic.records).filter((key) => key !== "unscreened" && key !== "screening")));
  });

  it("reads a topic with no run as settled, and a run not yet read as not", () => {
    expect(keys({ ...topic.records, review: null })).not.toContain("review");
    const { review: _review, ...unread } = topic.records;
    expect(keys(unread)).not.toContain("review");
  });
});

describe("openLines votes", () => {
  it("counts a withdrawn vote as no vote", () => {
    const props = [prop("s1", Prop_Type.Statement, "a")];
    expect(summary({ ...empty, props, myVotes: [vote("s1", true)] })).toHaveLength(1);
    expect(summary({ ...empty, props, myVotes: [vote("s1")] })).toEqual([]);
  });
});
