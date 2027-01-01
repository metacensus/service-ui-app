import { Prop_Type, Vote_Position, type Run } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PaperRow } from "@/features/papers";
import type { RecordKind, TopicRecords } from "../model/counts";
import { sinceOf } from "../model/since";
import Activity from "./Activity";

const frame = vi.hoisted(() => ({ read: undefined as unknown }));

vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());
vi.mock("../data/frame", () => ({ useTopicRecords: () => frame.read }));
vi.mock("@/features/extraction/useExtractionTab", () => ({ useExtractionTab: () => "review" }));
vi.mock("@/features/members", async (importOriginal) => {
  const { loaded } = await import("../queryFixtures");
  return {
    ...(await importOriginal<object>()),
    useUsers: () => loaded([{ id: "ana", name: "Ana Reyes" }, { id: "ben", name: "Ben Okoye" }]),
  };
});
vi.mock("@/features/papers", async (importOriginal) => {
  const { paperNamesStub } = await import("../queryFixtures");
  return paperNamesStub(await importOriginal<object>());
});

const now = new Date();
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
// Three times on one UTC day two days back, so that a day's votes fold whatever the hour the test runs.
const earlier = (hour: number) => {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return (now.getTime() - (midnight - 2 * 24 * 60 * 60 * 1000 + hour * 60 * 60 * 1000)) / (24 * 60 * 60 * 1000);
};
const paper = (id: string, days: number, authorId: string) => ({ id, recorded: daysAgo(days), authorId }) as unknown as PaperRow;
const prop = (id: string, type: Prop_Type, days: number, authorId: string) =>
  ({ id, authorId, recorded: daysAgo(days), content: { topicId: "t", type, description: "" } }) as TopicRecords["props"][number];
const vote = (propId: string, userId: string, days: number) =>
  ({ recorded: daysAgo(days), content: { topicId: "t", propId, userId, position: Vote_Position.For } }) as TopicRecords["votes"][number];
const empty: TopicRecords = { papers: [], props: [], votes: [], runs: [], members: [] };

const read = (state: { isPending?: boolean; isFetching?: boolean; isError?: boolean } = {}) => ({ isPending: false, isFetching: false, isError: false, refetch: async () => {}, ...state });

/** The activity of `records`, with the reads of the kinds in `states` pending or failed, and the others arrived. */
const show = (records: Partial<TopicRecords>, states: Partial<Record<RecordKind, { isPending?: boolean; isError?: boolean }>> = {}) => {
  frame.read = {
    records,
    since: records.votes && records.members ? sinceOf("ana", records.votes, records.members) : null,
    userId: "ana",
    reads: Object.fromEntries((["papers", "props", "votes", "runs", "members"] as const).map((kind) => [kind, read(states[kind])])),
    retry: () => () => {},
  };
  return renderToStaticMarkup(<Activity topicId="t1" />).replaceAll("<!-- -->", "");
};

afterEach(() => {
  frame.read = undefined;
});

type Field = {
  records: TopicRecords;
  /** The aria-labels of the chart's segments, each by its count and kind. */
  segments: RegExp[];
  /** What the feed says, newest first. */
  feed: string[];
  /** Who led the day's votes, and how many others voted with them. */
  voted: string;
  /** Events after the reader's own latest vote. */
  fresh: number;
};

// Two unrelated fields whose topics differ in shape: counts, kinds of proposition, runs, members and votes.
const fields: Record<string, Field> = {
  soil: {
    records: {
      papers: [paper("soil-1", 1, "ana"), paper("soil-2", 40, "ben")],
      props: [prop("s1", Prop_Type.Statement, 3, "ana")],
      votes: [vote("s1", "ana", 2), vote("s1", "ben", 2)],
      runs: [{ id: "r", recorded: daysAgo(10), userId: "ben" } as Run],
      members: [{ id: "ana", joined: daysAgo(90) }, { id: "ben", joined: daysAgo(60) }],
    },
    segments: [/^1 paper,/, /^1 proposition,/, /^2 votes,/, /^1 run,/, /^1 member,/],
    feed: ["soil-1", "cast", "a statement", "a run", "soil-2", "joined"],
    voted: "Ben Okoye\u2069 and 1 other cast",
    fresh: 1,
  },
  orbits: {
    records: {
      papers: [paper("orb-1", 4, "ben"), paper("orb-2", 5, "ben"), paper("orb-3", 6, "ben")],
      props: [prop("g1", Prop_Type.GuidelineStatement, 8, "ana"), prop("u1", Prop_Type.UserAdmit, 12, "ben"), prop("q", Prop_Type.TopicQuestion, 20, "ana")],
      votes: [vote("g1", "ben", earlier(1)), vote("g1", "ben", earlier(2)), vote("g1", "ana", earlier(3))],
      runs: [],
      members: [{ id: "ana", joined: daysAgo(70) }],
    },
    segments: [/^\d papers?,/, /^\d propositions?,/, /^2 votes,/, /^1 member,/],
    feed: ["cast", "orb-1", "orb-2", "orb-3", "a guideline statement", "a member admission", "a topic question", "joined"],
    voted: "You and 1 other cast",
    fresh: 0,
  },
};

describe.each(Object.entries(fields))("the activity panel of the %s topic", (_name, field) => {
  const html = show(field.records);

  it("draws a segment for each kind of event, naming its count, kind and week", () => {
    const labels = [...html.matchAll(/class="mc-chart-mark" role="img" aria-label="([^"]+)"/g)].map((match) => match[1]);
    for (const segment of field.segments) expect(labels.some((label) => segment.test(label))).toBe(true);
    for (const label of labels) expect(label).toMatch(/, week of \d+ \w+ \d{4}$/);
  });

  it("lists the newest events first, how long ago, the reader named You", () => {
    const feed = html.slice(html.indexOf('aria-label="Recent events"'));
    const order = field.feed.map((text) => feed.indexOf(text));
    expect(order.every((at) => at > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(feed).toContain("You");
    expect(feed).toContain(field.voted);
    expect(feed).toMatch(/(yesterday|\d+ days ago)/);
  });

  it("links an event to its page and leaves the topic question unlinked", () => {
    const feed = html.slice(html.indexOf('aria-label="Recent events"'));
    expect(feed).not.toContain("topic-dashboard");
    expect(feed).toMatch(/href="\/topics\/t1\/topic-/);
  });

  it("marks the events newer than since", () => {
    expect(html.match(/>New</g) ?? []).toHaveLength(field.fresh);
  });
});

describe("the activity panel's other states", () => {
  it("reads loading, failed and empty apart", () => {
    expect(show({}, { papers: { isPending: true } })).toContain("Loading the topic&#x27;s activity");
    const failed = show({ ...empty, papers: undefined }, { papers: { isError: true } });
    expect(failed).toContain("Could not load the papers, so their events are left out.");
    expect(failed).toContain("Try again");
    expect(failed).not.toContain("Activity starts once papers are added");
    const fresh = show(empty);
    expect(fresh).toContain("Activity starts once papers are added to this topic.");
    expect(fresh).toContain('href="/topics/t1/topic-papers"');
    expect(fresh).not.toContain("<figure");
  });

  it("draws the kinds that arrived and says which failed, with a retry", () => {
    const html = show({ ...empty, votes: undefined, papers: [paper("p1", 2, "ana")] }, { votes: { isError: true } });
    expect(html).toContain("Could not load the votes, so their events are left out.");
    expect(html).toContain("Try again");
    expect(html).toMatch(/aria-label="1 paper, week of/);
    expect(html).not.toContain("Since");
  });

  it("draws a topic that is only papers as papers alone", () => {
    const html = show({ ...empty, papers: [paper("p1", 2, "ana"), paper("p2", 9, "ana")] });
    expect(html).toContain("<figure");
    expect(html).toMatch(/aria-label="1 paper, week of/);
    expect(html).not.toMatch(/aria-label="\d+ (propositions?|votes?|runs?|members?), week of/);
    expect(html.slice(0, html.indexOf("<svg role"))).not.toContain("Propositions");
    expect(html).toContain("added");
  });

  it("keeps the feed and says so when every event is older than the chart", () => {
    const html = show({ ...empty, papers: [paper("p1", 400, "ben")] });
    expect(html).toContain("in the last 16 weeks");
    expect(html).not.toContain("<figure");
    expect(html).toContain("last year");
  });
});
