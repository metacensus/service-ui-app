import type { PaperRow } from "@/features/papers";
import { Prop_Type, RunPaper_Outcome, Vote_Position, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { pipeline, type PipelineRecords } from "./pipeline";
import { sinceOf } from "./since";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`;
const paper = (id: string, day: number) => ({ id, recorded: at(day) }) as unknown as PaperRow;
const proposal = (id: string, type: Prop_Type, paperId: string, day: number, removal = false): NonNullable<PipelineRecords["props"]>[number] =>
  ({ id, recorded: at(day), removal: removal ? { recorded: at(day) } : undefined, content: { topicId: "t", type, description: "", subject: { paperId } } }) as never;
const vote = (propId: string, userId: string, position: Vote_Position, day = 10) =>
  ({ recorded: at(day), content: { topicId: "t", propId, userId, position } }) as NonNullable<PipelineRecords["votes"]>[number];
const run = (id: string, day: number, papers: [string, RunPaper_Outcome][]): Run =>
  ({ id, name: `run ${id}`, recorded: at(day), seal: {}, papers: papers.map(([paperId, outcome]) => ({ paperId, outcome })) }) as unknown as Run;
const everyone = (...ids: string[]) => ids.map((id) => ({ id, joined: at(1) }));

type Topic = { records: PipelineRecords; reader: string; total: number; screen: Record<string, number>; eligible: Record<string, number>; run: Record<string, number>; note: string; newest: [string, boolean][] };

// Two topics in unrelated fields that differ in shape: papers, proposal types, runs and members. One set of assertions holds for both.
const topics: Record<string, () => Topic> = {
  soil: () => {
    const p = (n: number) => `soil-${n}`;
    const members = everyone("a", "b", "c");
    const records: PipelineRecords = {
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
    return {
      records,
      reader: "a",
      total: 7,
      screen: { for: 1, against: 1, open: 1 },
      eligible: { against: 1 },
      run: { extracted: 2, failed: 1 },
      note: "run new",
      newest: [[p(7), true], [p(6), true], [p(5), true], [p(4), false], [p(3), false], [p(2), false]],
    };
  },
  orbit: () => {
    const p = (n: number) => `orbit-${n}`;
    const members = everyone("u", "v", "w", "x", "y");
    const records: PipelineRecords = {
      papers: [paper(p(1), 2), paper(p(2), 5), paper(p(3), 12), paper(p(4), 14)],
      props: [
        proposal("s1", Prop_Type.PaperScreen, p(1), 3),
        proposal("s2", Prop_Type.PaperScreen, p(2), 6),
        proposal("e1", Prop_Type.PaperEligible, p(2), 7),
        proposal("q1", Prop_Type.Statement, p(1), 7),
      ],
      votes: [vote("s1", "u", Vote_Position.For), vote("s1", "v", Vote_Position.For), vote("s1", "w", Vote_Position.Abstain)],
      runs: [run("only", 9, [[p(1), RunPaper_Outcome.Failed], [p(2), RunPaper_Outcome.Failed], [p(3), RunPaper_Outcome.Failed], [p(4), RunPaper_Outcome.Failed]])],
      members,
    };
    return {
      records,
      reader: "u",
      total: 4,
      screen: { for: 1, open: 1 },
      eligible: { open: 1 },
      run: { failed: 4 },
      note: "run only",
      newest: [[p(4), true], [p(3), true], [p(2), false], [p(1), false]],
    };
  },
};

const counts = (row: { segments: { key: string; count: number }[] }) => Object.fromEntries(row.segments.map((s) => [s.key, s.count]));

describe.each(Object.keys(topics))("pipeline in %s", (field) => {
  const topic = topics[field]!();
  const { records } = topic;
  // The reader last voted on day 10.
  const result = pipeline("t1", records, sinceOf(topic.reader, records.votes!, records.members!));
  const row = (key: string) => result.rows.find((r) => r.key === key)!;

  it("shares one scale, the topic's paper count, across four rows", () => {
    expect(result.total).toBe(topic.total);
    expect(result.rows.map((r) => r.name)).toEqual(["In the topic", "Title and abstract", "Full text", "Read by the latest run"]);
    expect(counts(row("topic"))).toEqual({ all: topic.total });
  });

  it("splits each proposal row by the tally's majority, over each paper's latest proposal", () => {
    expect(counts(row("screen"))).toEqual(topic.screen);
    expect(counts(row("eligible"))).toEqual(topic.eligible);
  });

  it("splits the newest run's papers of this topic by outcome", () => {
    expect(row("run").note).toBe(topic.note);
    expect(counts(row("run"))).toEqual(topic.run);
  });

  it("names the reads a row lacks and draws the rows that have theirs", () => {
    const { votes: _votes, runs: _runs, ...partial } = records;
    const lacking = pipeline("t1", partial, null);
    expect(lacking.rows.map((r) => [r.key, r.missing])).toEqual([["topic", []], ["screen", ["votes"]], ["eligible", ["votes"]], ["run", ["runs"]]]);
    expect(counts(lacking.rows.find((r) => r.key === "topic")!)).toEqual({ all: topic.total });
    expect(lacking.newest.every((paper) => !paper.isNew)).toBe(true);
  });

  it("gives every segment its count, unit and state in its text, and the page holding its papers", () => {
    for (const { segments, name } of result.rows)
      for (const segment of segments) {
        const unit = segment.count === 1 ? "paper" : "papers";
        expect(segment.text).toBe(`${segment.count} ${unit} ${segment.state}`);
        expect(segment.title).toBe(`${name}: ${segment.count} ${unit}, ${segment.state}`);
        expect(segment.count).toBeLessThanOrEqual(result.total);
        expect(segment.to).toBe(row("run").segments.includes(segment) ? "/topics/t1/topic-review/schema" : "/topics/t1/topic-papers");
      }
  });

  it("names the six newest papers, newest first, marking those after Since", () => {
    expect(result.newest.map((n) => [n.paperId, n.isNew])).toEqual(topic.newest);
    expect(result.proposed).toBe(true);
  });
});

describe("pipeline of a sparse topic", () => {
  const empty: PipelineRecords = { papers: [], props: [], votes: [], runs: [], members: [] };

  it("holds four empty rows for a new topic", () => {
    const result = pipeline("t1", empty, sinceOf(undefined, [], []));
    expect(result.total).toBe(0);
    expect(result.rows).toHaveLength(4);
    expect(result.rows.every((r) => r.segments.length === 0 && r.empty.length > 0)).toBe(true);
    expect(result.newest).toEqual([]);
  });

  it("takes the dated run over a run with no recorded time, however it is listed", () => {
    const unrecorded = { ...run("none", 0, [["x", RunPaper_Outcome.Failed]]), recorded: undefined } as Run;
    const dated = run("dated", 5, [["x", RunPaper_Outcome.Extracted]]);
    const result = pipeline("t1", { ...empty, papers: [paper("x", 2)], runs: [unrecorded, dated] }, sinceOf(undefined, [], []));
    expect(result.rows.find((r) => r.key === "run")?.note).toBe("run dated");
    expect(counts(result.rows.find((r) => r.key === "run")!)).toEqual({ extracted: 1 });
  });

  it("reads the newest sealed run, else the run the URL names, and none when no run is sealed", () => {
    const sealed = run("sealed", 3, [["x", RunPaper_Outcome.Extracted]]);
    const writing = { ...run("writing", 6, [["x", RunPaper_Outcome.Failed]]), seal: undefined } as Run;
    const note = (records: Partial<PipelineRecords>) =>
      pipeline("t1", { ...empty, papers: [paper("x", 2)], ...records }, sinceOf(undefined, [], [])).rows.find((r) => r.key === "run")?.note;
    expect(note({ runs: [sealed, writing] })).toBe("run sealed");
    expect(note({ runs: [sealed, writing], runId: "writing" })).toBe("run writing");
    expect(note({ runs: [writing] })).toBeUndefined();
  });

  it("reads a topic of only papers as unproposed", () => {
    const result = pipeline("t1", { ...empty, papers: [paper("x", 2)] }, sinceOf(undefined, [], []));
    expect(result.proposed).toBe(false);
    expect(counts(result.rows[0]!)).toEqual({ all: 1 });
    expect(result.rows[0]!.segments[0]).toMatchObject({ text: "1 paper in the topic", title: "In the topic: 1 paper, in the topic" });
  });
});
