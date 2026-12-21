import { Prop_Type, Vote_Position, type Run } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PaperRow } from "@/features/papers";
import type { TopicRecords } from "../model/counts";
import { sinceOf } from "../model/since";
import Activity from "./Activity";

const frame = vi.hoisted(() => ({ read: undefined as unknown }));

vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());
vi.mock("../data/frame", () => ({ useTopicRecords: () => frame.read }));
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
const paper = (id: string, days: number, authorId: string) => ({ id, recorded: daysAgo(days), authorId }) as unknown as PaperRow;
const prop = (id: string, type: Prop_Type, days: number, authorId: string) =>
  ({ id, authorId, recorded: daysAgo(days), content: { topicId: "t", type, description: "" } }) as TopicRecords["props"][number];
const vote = (propId: string, userId: string, days: number) =>
  ({ recorded: daysAgo(days), content: { topicId: "t", propId, userId, position: Vote_Position.For } }) as TopicRecords["votes"][number];
const empty: TopicRecords = { papers: [], props: [], votes: [], runs: [], questions: [], members: [] };

const busy = (ids: { papers: [string, string]; statement: string }): TopicRecords => ({
  papers: [paper(ids.papers[0], 1, "ana"), paper(ids.papers[1], 40, "ben")],
  props: [prop(ids.statement, Prop_Type.Statement, 3, "ana")],
  votes: [vote(ids.statement, "ana", 2), vote(ids.statement, "ben", 2)],
  runs: [{ id: "r", recorded: daysAgo(10), userId: "ben" } as Run],
  questions: [],
  members: [{ id: "ana", joined: daysAgo(90) }, { id: "ben", joined: daysAgo(60) }],
});

const show = (records: TopicRecords | null, state: { isPending?: boolean; isError?: boolean } = {}) => {
  frame.read = {
    records,
    since: records ? sinceOf("ana", records.votes, records.members) : null,
    userId: "ana",
    isPending: false,
    isError: false,
    refetch: async () => {},
    ...state,
  };
  return renderToStaticMarkup(<Activity topicId="t1" />).replaceAll("<!-- -->", "");
};

afterEach(() => {
  frame.read = undefined;
});

// The same assertions under two unrelated fields: only the ids differ.
describe.each([
  ["soil", { papers: ["soil-1", "soil-2"], statement: "s1" }],
  ["orbits", { papers: ["orb-1", "orb-2"], statement: "x1" }],
] as const)("the activity panel of the %s topic", (_name, ids) => {
  const html = show(busy({ papers: [...ids.papers], statement: ids.statement }));

  it("draws a segment for each kind of event, naming its count, kind and week", () => {
    expect(html).toMatch(/aria-label="1 paper, week of \d+ \w+ \d{4}"/);
    expect(html).toMatch(/aria-label="1 proposition, week of/);
    expect(html).toMatch(/aria-label="2 votes, week of/);
    expect(html).toMatch(/aria-label="1 run, week of/);
    expect(html).toMatch(/aria-label="1 member, week of/);
  });

  it("lists the newest events first, the reader named You, with how long ago", () => {
    const feed = html.slice(html.indexOf('aria-label="Recent events"'));
    const order = [`${ids.papers[0]}`, "cast", "a statement", "a run", `${ids.papers[1]}`, "joined"].map((text) => feed.indexOf(text));
    expect(order.every((at) => at > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(feed).toContain("You");
    expect(feed).toContain("Ben Okoye\u2069 and 1 other cast");
    expect(feed).toContain("Ben Okoye");
    expect(feed).toContain("yesterday");
    expect(feed).toContain(`href="/topics/t1/topic-consensus-statements"`);
  });

  it("marks the events newer than since", () => {
    // Since is the reader's own latest vote, two days ago: the paper added yesterday is new, the statement made before it is not.
    expect(html.match(/>New</g)).toHaveLength(1);
  });

  it("marks since on the chart", () => {
    expect(html).toContain("Since");
  });
});

describe("the activity panel's other states", () => {
  it("reads loading, failed and empty apart", () => {
    expect(show(null, { isPending: true })).toContain("Loading the topic&#x27;s activity");
    const failed = show(null, { isError: true });
    expect(failed).toContain("Could not load the topic&#x27;s activity.");
    expect(failed).toContain("Try again");
    const fresh = show(empty);
    expect(fresh).toContain("Activity starts once papers are added to this topic.");
    expect(fresh).toContain('href="/topics/t1/topic-papers"');
    expect(fresh).not.toContain("<figure");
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
