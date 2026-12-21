import type { PaperRow } from "@/features/papers";
import { Prop_Type, RunPaper_Outcome, Vote_Position, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { pipeline, type PipelineRecords } from "./pipeline";
import { sinceOf } from "./since";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`;
const paper = (id: string, day: number) => ({ id, recorded: at(day) }) as unknown as PaperRow;
const proposal = (id: string, type: Prop_Type, paperId: string, day: number, removal = false): PipelineRecords["props"][number] =>
  ({ id, recorded: at(day), removal: removal ? { recorded: at(day) } : undefined, content: { topicId: "t", type, description: "", subject: { paperId } } }) as never;
const vote = (propId: string, userId: string, position: Vote_Position, day = 10) =>
  ({ recorded: at(day), content: { topicId: "t", propId, userId, position } }) as PipelineRecords["votes"][number];
const run = (id: string, day: number, papers: [string, RunPaper_Outcome][]): Run =>
  ({ id, name: `run ${id}`, recorded: at(day), papers: papers.map(([paperId, outcome]) => ({ paperId, outcome })) }) as unknown as Run;
const members = [{ id: "a", joined: at(1) }, { id: "b", joined: at(1) }, { id: "c", joined: at(1) }];


// The same shapes under two unrelated fields: only the ids differ, so one set of assertions holds for both.
const topicOf = (prefix: string): PipelineRecords => {
  const p = (n: number) => `${prefix}-${n}`;
  return {
    papers: [paper(p(1), 2), paper(p(2), 4), paper(p(3), 6), paper(p(4), 8), paper(p(5), 11), paper(p(6), 12), paper(p(7), 13)],
    props: [
      proposal("s1", Prop_Type.PaperScreen, p(1), 3),
      proposal("s2", Prop_Type.PaperScreen, p(2), 5),
      proposal("s3", Prop_Type.PaperScreen, p(3), 7),
      proposal("s3b", Prop_Type.PaperScreen, p(3), 9),
      proposal("s9", Prop_Type.PaperScreen, "elsewhere", 7),
      proposal("e1", Prop_Type.PaperEligible, p(1), 8),
      proposal("e2", Prop_Type.PaperEligible, p(2), 8, true),
    ],
    votes: [
      vote("s1", "a", Vote_Position.For),
      vote("s1", "b", Vote_Position.For),
      vote("s2", "a", Vote_Position.Against),
      vote("s2", "b", Vote_Position.Against),
      vote("s3", "a", Vote_Position.For),
      vote("s3b", "a", Vote_Position.For),
      vote("s3b", "b", Vote_Position.Against),
      vote("e1", "c", Vote_Position.Against),
      vote("e1", "b", Vote_Position.Against),
    ],
    runs: [
      run("old", 3, [[p(1), RunPaper_Outcome.Failed]]),
      run("new", 10, [[p(1), RunPaper_Outcome.Extracted], [p(2), RunPaper_Outcome.Extracted], [p(3), RunPaper_Outcome.Failed], ["elsewhere", RunPaper_Outcome.Extracted]]),
    ],
    members,
  };
};

const counts = (row: { segments: { key: string; count: number }[] }) => Object.fromEntries(row.segments.map((s) => [s.key, s.count]));

describe.each(["soil", "orbit"])("pipeline in %s", (prefix) => {
  const records = topicOf(prefix);
  // The reader last voted on day 10.
  const result = pipeline("t1", records, sinceOf("a", records.votes, members));
  const row = (key: string) => result.rows.find((r) => r.key === key)!;

  it("shares one scale, the topic's paper count, across four rows", () => {
    expect(result.total).toBe(7);
    expect(result.rows.map((r) => r.name)).toEqual(["In the topic", "Title and abstract", "Full text", "Read by the latest run"]);
    expect(counts(row("topic"))).toEqual({ all: 7 });
  });

  it("splits each proposal row by the tally's majority, over each paper's latest proposal", () => {
    expect(counts(row("screen"))).toEqual({ for: 1, against: 1, open: 1 });
    expect(counts(row("eligible"))).toEqual({ against: 1 });
  });

  it("splits the newest run's papers of this topic by outcome", () => {
    expect(row("run").note).toBe("run new");
    expect(counts(row("run"))).toEqual({ extracted: 2, failed: 1 });
  });

  it("gives every segment its count, unit and the page holding its papers", () => {
    const [first] = row("screen").segments;
    expect(first).toMatchObject({ title: "Title and abstract: 1 paper, for", to: "/topics/t1/topic-papers" });
    expect(row("run").segments.map((s) => [s.title, s.to])).toEqual([
      ["Read by the latest run: 2 papers, extracted", "/topics/t1/topic-review/results"],
      ["Read by the latest run: 1 paper, failed", "/topics/t1/topic-review/results"],
    ]);
  });

  it("names the six newest papers, newest first, marking those after Since", () => {
    expect(result.newest.map((n) => n.paperId)).toEqual([7, 6, 5, 4, 3, 2].map((n) => `${prefix}-${n}`));
    expect(result.newest.map((n) => n.isNew)).toEqual([true, true, true, false, false, false]);
    expect(result.proposed).toBe(true);
  });
});

describe("pipeline of a sparse topic", () => {
  const empty: PipelineRecords = { papers: [], props: [], votes: [], runs: [], members: [] };

  it("holds four empty rows for a new topic", () => {
    const result = pipeline("t1", empty, sinceOf(undefined, [], []));
    expect(result.total).toBe(0);
    expect(result.rows).toHaveLength(4);
    expect(result.rows.every((r) => r.segments.length === 0)).toBe(true);
    expect(result.newest).toEqual([]);
  });

  it("reads a topic of only papers as unproposed", () => {
    const result = pipeline("t1", { ...empty, papers: [paper("x", 2)] }, sinceOf(undefined, [], []));
    expect(result.proposed).toBe(false);
    expect(counts(result.rows[0]!)).toEqual({ all: 1 });
    expect(result.rows[0]!.segments[0]!.title).toBe("In the topic: 1 paper, in the topic");
  });
});
