import { Prop_Type, Vote_Position, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import type { PaperRow } from "@/features/papers";
import { activityEvents, ago, FEED, segments, weekStart, weeklyBins } from "./activity";
import type { TopicRecords } from "./counts";

const now = new Date("2026-12-21T10:00:00Z");
const at = (iso: string) => `${iso}T12:00:00Z`;
const paper = (id: string, day: string, authorId = "a") => ({ id, recorded: at(day), authorId }) as unknown as PaperRow;
const prop = (id: string, type: Prop_Type, day: string, authorId = "a", removed = false) =>
  ({ id, authorId, recorded: at(day), removal: removed ? { recorded: at(day) } : undefined, content: removed ? undefined : { topicId: "t", type, description: "" } }) as TopicRecords["props"][number];
const vote = (propId: string, userId: string, time: string, removed = false) =>
  ({ recorded: time, removal: removed ? { recorded: time } : undefined, content: { topicId: "t", propId, userId, position: Vote_Position.For } }) as TopicRecords["votes"][number];

// The same shapes under two unrelated fields: only the ids and text differ.
const fields: Record<string, TopicRecords> = {
  soil: {
    papers: [paper("soil-1", "2026-12-17", "ana"), paper("soil-2", "2026-12-16", "ben"), paper("old", "2025-01-05", "ana")],
    props: [prop("s1", Prop_Type.Statement, "2026-12-15", "ana"), prop("c1", Prop_Type.PaperScreen, "2026-12-08", "ben"), prop("gone", Prop_Type.Statement, "2026-12-14", "ben", true)],
    votes: [
      vote("s1", "ana", "2026-12-18T08:00:00Z"),
      vote("s1", "ben", "2026-12-18T17:30:00Z"),
      vote("s1", "ben", "2026-12-18T20:00:00Z", true),
      vote("c1", "ana", "2026-12-19T09:00:00Z"),
    ],
    runs: [{ id: "r1", recorded: at("2026-12-19"), userId: "ben" } as Run],
    members: [{ id: "ana", joined: at("2026-09-01") }, { id: "ben", joined: at("2026-12-10") }, { id: "dated-never" }],
    questions: [],
  },
  orbits: {
    papers: [paper("orb-1", "2026-12-17", "ana"), paper("orb-2", "2026-12-16", "ben"), paper("old", "2025-01-05", "ana")],
    props: [prop("x1", Prop_Type.Statement, "2026-12-15", "ana"), prop("c9", Prop_Type.PaperScreen, "2026-12-08", "ben"), prop("gone", Prop_Type.Statement, "2026-12-14", "ben", true)],
    votes: [
      vote("x1", "ana", "2026-12-18T08:00:00Z"),
      vote("x1", "ben", "2026-12-18T17:30:00Z"),
      vote("x1", "ben", "2026-12-18T20:00:00Z", true),
      vote("c9", "ana", "2026-12-19T09:00:00Z"),
    ],
    runs: [{ id: "r7", recorded: at("2026-12-19"), userId: "ben" } as Run],
    members: [{ id: "ana", joined: at("2026-09-01") }, { id: "ben", joined: at("2026-12-10") }, { id: "dated-never" }],
    questions: [],
  },
};

describe.each(Object.entries(fields))("the activity of the %s topic", (_name, records) => {
  const events = activityEvents("t1", records);

  it("lists the dated events newest first, a day's standing votes folded into one led by its latest voter", () => {
    expect(events.map((event) => [event.kind, event.at.toISOString().slice(0, 10), event.actorId, event.count])).toEqual([
      ["run", "2026-12-19", "ben", 1],
      ["vote", "2026-12-19", "ana", 1],
      ["vote", "2026-12-18", "ben", 2],
      ["paper", "2026-12-17", "ana", 1],
      ["paper", "2026-12-16", "ben", 1],
      ["proposition", "2026-12-15", "ana", 1],
      ["member", "2026-12-10", "ben", 1],
      ["proposition", "2026-12-08", "ben", 1],
      ["member", "2026-09-01", "ana", 1],
      ["paper", "2025-01-05", "ana", 1],
    ]);
    expect(events.find((event) => event.key === "votes-2026-12-18")).toMatchObject({ people: 2 });
    expect(events.length).toBeGreaterThan(FEED);
  });

  it("links each event to the page holding it", () => {
    const to = (key: string) => events.find((event) => event.key.startsWith(key))?.to;
    expect(to("paper-")).toBe("/topics/t1/topic-papers");
    expect(to("prop-s1") ?? to("prop-x1")).toBe("/topics/t1/topic-consensus-statements");
    expect(to("votes-2026-12-18")).toBe("/topics/t1/topic-consensus-statements");
    expect(to("votes-2026-12-19")).toBe("/topics/t1/topic-papers");
    expect(to("member-")).toBe("/topics/t1/topic-contributors");
  });

  it("bins the last 16 weeks by kind, each week starting on a Monday", () => {
    const bins = weeklyBins(events, now);
    expect(bins).toHaveLength(16);
    expect(bins[15].start.toISOString()).toBe("2026-12-21T00:00:00.000Z");
    expect(bins[0].start.toISOString()).toBe("2026-09-07T00:00:00.000Z");
    const by = (start: string) => bins.find((bin) => bin.start.toISOString().startsWith(start))?.counts;
    expect(by("2026-12-14")).toEqual({ paper: 2, proposition: 1, vote: 3, run: 1, member: 0 });
    expect(by("2026-12-07")).toEqual({ paper: 0, proposition: 1, vote: 0, run: 0, member: 1 });
    expect(by("2026-12-21")).toEqual({ paper: 0, proposition: 0, vote: 0, run: 0, member: 0 });
    // The member who joined in September and the paper added in 2025 fall before the window.
    expect(bins.reduce((sum, bin) => sum + bin.counts.member, 0)).toBe(1);
    expect(bins.reduce((sum, bin) => sum + bin.counts.paper, 0)).toBe(2);
  });

  it("stacks a bar's non-empty kinds from the bottom, in the order papers, propositions, votes, runs, members", () => {
    const week = weeklyBins(events, now).slice(-2);
    expect(segments(week).map(({ week, kind, count, from, to }) => [week, kind, count, from, to])).toEqual([
      [0, "paper", 2, 0, 2],
      [0, "proposition", 1, 2, 3],
      [0, "vote", 3, 3, 6],
      [0, "run", 1, 6, 7],
    ]);
  });
});

describe("activity with nothing to show", () => {
  it("is empty for a new topic, and bins to zero for a topic whose events are all older than 16 weeks", () => {
    const empty: TopicRecords = { papers: [], props: [], votes: [], runs: [], questions: [], members: [] };
    expect(activityEvents("t", empty)).toEqual([]);
    const old = activityEvents("t", { ...empty, papers: [paper("p", "2025-01-05")] });
    expect(old).toHaveLength(1);
    expect(segments(weeklyBins(old, now))).toEqual([]);
  });

  it("leaves a record with no timestamp out", () => {
    const empty: TopicRecords = { papers: [], props: [], votes: [], runs: [], questions: [], members: [] };
    expect(activityEvents("t", { ...empty, papers: [{ id: "p", authorId: "a" } as PaperRow], runs: [{ id: "r", recorded: "" } as Run] })).toEqual([]);
  });
});

describe("weekStart", () => {
  it("is the Monday of the week in UTC, a Sunday belonging to the week before", () => {
    expect(weekStart(new Date("2026-12-20T23:59:00Z")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(weekStart(new Date("2026-12-21T00:00:00Z")).toISOString()).toBe("2026-12-21T00:00:00.000Z");
  });
});

describe("ago", () => {
  it("says how long before now", () => {
    const before = (ms: number) => new Date(now.getTime() - ms);
    const minute = 60_000;
    expect(ago(before(20_000), now)).toBe("just now");
    expect(ago(before(5 * minute), now)).toBe("5 minutes ago");
    expect(ago(before(3 * 60 * minute), now)).toBe("3 hours ago");
    expect(ago(before(24 * 60 * minute), now)).toBe("yesterday");
    expect(ago(before(3 * 24 * 60 * minute), now)).toBe("3 days ago");
    expect(ago(before(15 * 24 * 60 * minute), now)).toBe("2 weeks ago");
    expect(ago(before(90 * 24 * 60 * minute), now)).toBe("3 months ago");
    expect(ago(before(800 * 24 * 60 * minute), now)).toBe("2 years ago");
  });
});
