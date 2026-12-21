import { Prop_Type, Vote_Position, type Question, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import type { PaperRow } from "@/features/papers";
import { bandItems, tiles, type TopicRecords } from "./counts";
import { sinceOf } from "./since";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`;
const paper = (id: string, day: number) => ({ id, recorded: at(day) }) as unknown as PaperRow;
const prop = (id: string, type: Prop_Type, day: number) => ({ id, recorded: at(day), content: { topicId: "t", type, description: "" } }) as TopicRecords["props"][number];
const vote = (propId: string, userId: string, day: number) =>
  ({ recorded: at(day), content: { topicId: "t", propId, userId, position: Vote_Position.For } }) as TopicRecords["votes"][number];
const empty: TopicRecords = { papers: [], props: [], votes: [], runs: [], questions: [], members: [] };

// The same shapes under two unrelated fields: only the ids and text differ.
const fields: Record<string, TopicRecords> = {
  soil: {
    papers: [paper("soil-1", 2), paper("soil-2", 15), paper("soil-3", 16)],
    props: [prop("s1", Prop_Type.Statement, 14), prop("s2", Prop_Type.Statement, 16), prop("c1", Prop_Type.PaperScreen, 17), prop("q", Prop_Type.TopicQuestion, 3)],
    votes: [vote("s1", "me", 10), vote("s1", "other", 17), vote("s2", "other", 18)],
    runs: [{ id: "r1", recorded: at(19) } as Run],
    questions: [{ id: "e1", recorded: at(5) } as Question],
    members: [{ id: "me", joined: at(1) }, { id: "other", joined: at(18) }],
  },
  orbits: {
    papers: [paper("orb-1", 2), paper("orb-2", 15), paper("orb-3", 16)],
    props: [prop("x1", Prop_Type.Statement, 14), prop("x2", Prop_Type.Statement, 16), prop("c1", Prop_Type.PaperScreen, 17), prop("q", Prop_Type.TopicQuestion, 3)],
    votes: [vote("x1", "me", 10), vote("x1", "other", 17), vote("x2", "other", 18)],
    runs: [{ id: "r9", recorded: at(19) } as Run],
    questions: [{ id: "e9", recorded: at(5) } as Question],
    members: [{ id: "me", joined: at(1) }, { id: "other", joined: at(18) }],
  },
};

describe.each(Object.entries(fields))("the band and the count row of the %s topic", (_name, records) => {
  const since = sinceOf("me", records.votes, records.members, new Date("2026-12-20T00:00:00Z"));

  it("counts what is new since the reader last voted, each linking to its page", () => {
    expect(since.label).toBe("Since you last voted · 10 Dec");
    expect(bandItems("t1", records, since, "me")).toEqual([
      { key: "papers", text: "2 papers added", to: "/topics/t1/topic-papers" },
      { key: "prop-Statement", text: "2 statements made", to: "/topics/t1/topic-consensus-statements" },
      { key: "prop-PaperScreen", text: "1 paper screen made", to: "/topics/t1/topic-papers" },
      { key: "votes", text: "2 votes by others", to: "/topics/t1/topic-consensus-statements" },
      { key: "runs", text: "1 run recorded", to: "/topics/t1/topic-review/schema" },
      { key: "members", text: "1 member joined", to: "/topics/t1/topic-contributors" },
    ]);
  });

  it("has a tile for each page, with its count, unit and subline", () => {
    expect(tiles("t1", records, since)).toEqual([
      { name: "Papers", to: "/topics/t1/topic-papers", count: 3, unit: "papers", subline: "+2 since 10 Dec" },
      { name: "Extraction", to: "/topics/t1/topic-review/schema", count: 1, unit: "run", subline: "+1 since 10 Dec" },
      { name: "Analysis", to: "/topics/t1/topic-analysis", count: 1, unit: "evidence question", subline: "latest 5 Dec" },
      { name: "Workbench", to: "/topics/t1/topic-workbench", count: null, unit: "", subline: "Open the workbench" },
      { name: "Statements", to: "/topics/t1/topic-consensus-statements", count: 2, unit: "statements", subline: "1 with no majority yet" },
      { name: "Contributors", to: "/topics/t1/topic-contributors", count: 2, unit: "members", subline: "+1 since 10 Dec" },
    ]);
  });
});

describe("a new topic", () => {
  const since = sinceOf(undefined, [], [], new Date("2026-12-20T00:00:00Z"));

  it("has nothing new, and its tiles read zero", () => {
    expect(bandItems("t1", empty, since, undefined)).toEqual([]);
    const row = tiles("t1", empty, since);
    expect(row.filter((tile) => tile.count !== null).map((tile) => [tile.count, tile.subline])).toEqual(Array(5).fill([0, "none yet"]));
  });
});
