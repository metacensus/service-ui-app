import { Prop_Type, Vote_Position, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import type { PaperRow } from "@/features/papers";
import { activityEvents, ago, KINDS, segments, weekStart, weeklyBins, type Kind } from "./activity";
import type { TopicRecords } from "./counts";
import { pagesOf } from "./pages";

const now = new Date("2026-12-21T10:00:00Z");
const at = (iso: string) => `${iso}T12:00:00Z`;
const paper = (id: string, day: string, authorId = "a") => ({ id, recorded: at(day), authorId }) as unknown as PaperRow;
const prop = (id: string, type: Prop_Type, day: string, authorId = "a", removed = false) =>
  ({ id, authorId, recorded: at(day), removal: removed ? { recorded: at(day) } : undefined, content: removed ? undefined : { topicId: "t", type, description: "" } }) as TopicRecords["props"][number];
const vote = (propId: string, userId: string, time: string, removed = false) =>
  ({ recorded: time, removal: removed ? { recorded: time } : undefined, content: { topicId: "t", propId, userId, position: Vote_Position.For } }) as TopicRecords["votes"][number];

type Field = {
  records: TopicRecords;
  /** What each kind counts over every dated record, and within the 16 weeks. */
  totals: Record<Kind, number>;
  windowed: Record<Kind, number>;
  /** The latest voter of each day's votes, newest day first. */
  leaders: string[];
  /** Events with no page of their own to link to. */
  unlinked: number;
};

// Two unrelated fields whose topics differ in shape: counts, kinds of proposition, runs, members and who votes.
const fields: Record<string, Field> = {
  soil: {
    records: {
      papers: [paper("soil-1", "2026-12-17", "ana"), paper("soil-2", "2026-12-16", "ben"), paper("old", "2025-01-05", "ana")],
      props: [
        prop("s1", Prop_Type.Statement, "2026-12-15", "ana"),
        prop("c1", Prop_Type.PaperScreen, "2026-12-08", "ben"),
        prop("q", Prop_Type.TopicQuestion, "2026-12-01", "ana"),
        prop("gone", Prop_Type.Statement, "2026-12-14", "ben", true),
      ],
      votes: [
        vote("s1", "ana", "2026-12-18T08:00:00Z"),
        vote("s1", "ben", "2026-12-18T17:30:00Z"),
        vote("s1", "ben", "2026-12-18T20:00:00Z", true),
        vote("c1", "ana", "2026-12-19T09:00:00Z"),
      ],
      runs: [{ id: "r1", recorded: at("2026-12-19"), userId: "ben" } as Run],
      members: [{ id: "ana", joined: at("2026-09-01") }, { id: "ben", joined: at("2026-12-10") }, { id: "dated-never" }],
    },
    totals: { paper: 3, proposition: 3, vote: 4 - 1, run: 1, member: 2 },
    windowed: { paper: 2, proposition: 3, vote: 3, run: 1, member: 1 },
    leaders: ["ana", "ben"],
    unlinked: 1,
  },
  orbits: {
    records: {
      papers: [paper("orb-1", "2026-12-20", "cy"), paper("orb-2", "2026-12-19", "cy"), paper("orb-3", "2026-12-02", "di"), paper("orb-4", "2026-10-01", "di")],
      props: [prop("g1", Prop_Type.GuidelineStatement, "2026-12-18", "di"), prop("u1", Prop_Type.UserAdmit, "2026-12-11", "cy")],
      votes: [
        vote("g1", "cy", "2026-12-18T07:00:00Z"),
        vote("g1", "di", "2026-12-18T09:00:00Z"),
        vote("g1", "ed", "2026-12-18T10:00:00Z"),
        vote("g1", "ed", "2026-12-18T12:00:00Z"),
        vote("u1", "cy", "2026-12-12T12:00:00Z"),
      ],
      runs: [{ id: "r1", recorded: at("2026-12-14"), userId: "cy" } as Run, { id: "r2", recorded: at("2026-12-15"), userId: "di" } as Run],
      members: [{ id: "cy", joined: at("2026-11-01") }, { id: "di", joined: at("2026-11-20") }, { id: "ed", joined: at("2026-12-17") }],
    },
    // Ed's two votes on one prop are one standing vote.
    totals: { paper: 4, proposition: 2, vote: 4, run: 2, member: 3 },
    windowed: { paper: 4, proposition: 2, vote: 4, run: 2, member: 3 },
    leaders: ["ed", "cy"],
    unlinked: 0,
  },
};

const sum = (events: readonly { kind: Kind; count: number }[], kind: Kind) => events.filter((event) => event.kind === kind).reduce((n, event) => n + event.count, 0);

describe.each(Object.entries(fields))("the activity of the %s topic", (_name, field) => {
  const events = activityEvents("t1", field.records);

  it("lists dated events newest first, each kind counting what it should", () => {
    const times = events.map((event) => event.at.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    for (const kind of KINDS) expect(sum(events, kind)).toBe(field.totals[kind]);
  });

  it("folds a day's standing votes into one event led by its latest voter", () => {
    const days = events.filter((event) => event.kind === "vote");
    expect(days.map((event) => event.actorId)).toEqual(field.leaders);
    expect(new Set(days.map((event) => event.at.toISOString().slice(0, 10))).size).toBe(days.length);
    for (const day of days) expect(day.people).toBeGreaterThanOrEqual(1);
  });

  it("links an event to a page of the topic, and leaves unlinked the one whose page is the dashboard", () => {
    const linked = events.filter((event) => event.to !== undefined);
    expect(events.length - linked.length).toBe(field.unlinked);
    for (const event of linked) expect(event.to).toMatch(/^\/topics\/t1\/topic-[a-z-]+(\/[a-z-]+)?$/);
    expect(events.every((event) => event.to !== "/topics/t1/topic-dashboard")).toBe(true);
  });

  it("links a member event to Members and a run event to the Extraction tab given", () => {
    const tabbed = activityEvents("t1", field.records, "data");
    const members = tabbed.filter((event) => event.kind === "member");
    const runs = tabbed.filter((event) => event.kind === "run");
    expect(members.length).toBeGreaterThan(0);
    expect(runs.length).toBeGreaterThan(0);
    for (const event of members) expect(event.to).toBe("/topics/t1/topic-members");
    for (const event of runs) expect(event.to).toBe(pagesOf("t1", "data").extraction);
  });

  it("bins the last 16 weeks by kind, each week starting on a Monday", () => {
    const bins = weeklyBins(events, now);
    expect(bins).toHaveLength(16);
    expect(bins[15].start.toISOString()).toBe("2026-12-21T00:00:00.000Z");
    for (const bin of bins) expect(bin.start.getUTCDay()).toBe(1);
    for (const kind of KINDS) expect(bins.reduce((n, bin) => n + bin.counts[kind], 0)).toBe(field.windowed[kind]);
  });

  it("stacks each bar's non-empty kinds from the bottom in the order of KINDS", () => {
    const bins = weeklyBins(events, now);
    const parts = segments(bins);
    expect(parts.length).toBeGreaterThan(0);
    bins.forEach((bin, week) => {
      const bar = parts.filter((part) => part.week === week);
      const order = bar.map((part) => KINDS.indexOf(part.kind));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      bar.forEach((part, i) => {
        expect(part.from).toBe(i === 0 ? 0 : bar[i - 1].to);
        expect(part.to - part.from).toBe(bin.counts[part.kind]);
      });
    });
  });
});

describe("the activity of the soil topic in particular", () => {
  it("counts a withdrawn vote out, and a topic question unlinked", () => {
    const events = activityEvents("t1", fields.soil.records);
    expect(events.find((event) => event.key === "prop-q")?.to).toBeUndefined();
    expect(events.find((event) => event.key === "votes-2026-12-18")).toMatchObject({ count: 2, people: 2 });
    expect(events.find((event) => event.key === "votes-2026-12-19")?.to).toBe("/topics/t1/topic-papers");
  });
});

describe("activity with nothing to show", () => {
  it("is empty for a new topic, and bins to zero for a topic whose events are all older than 16 weeks", () => {
    const empty: TopicRecords = { papers: [], props: [], votes: [], runs: [], members: [] };
    expect(activityEvents("t", empty)).toEqual([]);
    const old = activityEvents("t", { ...empty, papers: [paper("p", "2025-01-05")] });
    expect(old).toHaveLength(1);
    expect(segments(weeklyBins(old, now))).toEqual([]);
  });

  it("leaves a record with no timestamp out", () => {
    const empty: TopicRecords = { papers: [], props: [], votes: [], runs: [], members: [] };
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
