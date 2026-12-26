import { Prop_Type, Vote_Position, type Question, type Run } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import type { PaperRow } from "@/features/papers";
import { bandItems, PROP_KINDS, type BandItem, type TopicRecords } from "./counts";
import { sinceOf } from "./since";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`;
const paper = (id: string, day: number) => ({ id, recorded: at(day) }) as unknown as PaperRow;
const prop = (id: string, type: Prop_Type, day: number) => ({ id, recorded: at(day), content: { topicId: "t", type, description: "" } }) as TopicRecords["props"][number];
const vote = (propId: string, userId: string, day: number) =>
  ({ recorded: at(day), content: { topicId: "t", propId, userId, position: Vote_Position.For } }) as TopicRecords["votes"][number];
const run = (id: string, day: number) => ({ id, recorded: at(day) }) as Run;
const question = (id: string, day: number) => ({ id, recorded: at(day) }) as Question;
const member = (id: string, day: number) => ({ id, joined: at(day) });
const empty: TopicRecords = { papers: [], props: [], votes: [], runs: [], questions: [], members: [] };

const base = "/topics/t1";
const item = (key: string, text: string, page: string): BandItem => ({ key, text, to: `${base}/${page}` });
const statements = "topic-consensus-statements";

type Field = { records: TopicRecords; band: BandItem[] };

// Two unrelated fields that differ in shape: their counts, which kinds of proposition they hold, their runs and their members.
const fields: Record<string, Field> = {
  soil: {
    records: {
      papers: [paper("soil-1", 2), paper("soil-2", 15), paper("soil-3", 16)],
      props: [
        prop("s1", Prop_Type.Statement, 14),
        prop("s2", Prop_Type.Statement, 16),
        prop("c1", Prop_Type.PaperScreen, 17),
        prop("q0", Prop_Type.TopicQuestion, 3),
        prop("q1", Prop_Type.TopicQuestion, 19),
      ],
      votes: [vote("s1", "me", 10), vote("s1", "other", 17), vote("s2", "other", 18), vote("s1", "other", 19)],
      runs: [run("r1", 19)],
      questions: [question("e1", 5)],
      members: [member("me", 1), member("other", 18)],
    },
    band: [
      item("papers", "2 papers added", "topic-papers"),
      item("prop-Statement", "2 statements proposed", statements),
      item("prop-PaperScreen", "1 paper screening proposed", "topic-papers"),
      item("votes", "2 votes by others", statements),
      item("runs", "1 run recorded", "topic-review/schema"),
      item("members", "1 member joined", "topic-contributors"),
    ],
  },
  orbits: {
    records: {
      papers: [paper("orb-1", 12)],
      props: [
        prop("s0", Prop_Type.Statement, 5),
        prop("x1", Prop_Type.Statement, 11),
        prop("g1", Prop_Type.GuidelineStatement, 15),
        prop("g2", Prop_Type.GuidelineStatement, 16),
        prop("u1", Prop_Type.UserAdmit, 17),
        prop("t1", Prop_Type.TopicChange, 18),
        prop("e1", Prop_Type.PaperEligible, 11),
      ],
      votes: [vote("s0", "me", 10), vote("x1", "a", 12), vote("x1", "b", 13), vote("x1", "a", 14), vote("g1", "b", 16)],
      runs: [run("r1", 11), run("r2", 12), run("r3", 19)],
      questions: [question("e1", 4), question("e2", 6)],
      members: [member("me", 1), member("a", 2), member("b", 12), member("c", 15), member("d", 19)],
    },
    band: [
      item("papers", "1 paper added", "topic-papers"),
      item("prop-Statement", "1 statement proposed", statements),
      item("prop-GuidelineStatement", "2 guideline statements proposed", statements),
      item("prop-UserAdmit", "1 member admission proposed", "topic-contributors"),
      item("prop-PaperEligible", "1 full-text eligibility assessment proposed", "topic-papers"),
      item("votes", "3 votes by others", statements),
      item("runs", "3 runs recorded", "topic-review/schema"),
      item("members", "3 members joined", "topic-contributors"),
    ],
  },
};

const now = new Date("2026-12-20T00:00:00Z");

describe.each(Object.entries(fields))("the band of the %s topic", (_name, { records, band }) => {
  const since = sinceOf("me", records.votes, records.members, now);

  it("counts what is new since the reader last voted, each linking to its page", () => {
    expect(since.label).toBe("Since you last voted · 10 Dec");
    expect(bandItems("t1", records, since, "me")).toEqual(band);
  });
});

describe("a vote in the band", () => {
  const members = [member("me", 1), member("other", 2)];
  const since = sinceOf("me", [vote("p", "me", 10)], members, now);
  const counted = (votes: TopicRecords["votes"]) => bandItems("t1", { ...empty, votes, members }, since, "me").find((band) => band.key === "votes")?.text;

  it("counts once however many times its voter re-voted", () => {
    expect(counted([vote("p", "other", 12), vote("p", "other", 14), vote("p", "other", 16)])).toBe("1 vote by others");
  });

  it("counts a voter once for each proposition", () => {
    expect(counted([vote("p", "other", 12), vote("q", "other", 14), vote("q", "other", 15)])).toBe("2 votes by others");
  });

  it("leaves out the reader's own", () => {
    expect(counted([vote("p", "me", 12)])).toBeUndefined();
  });
});

describe("the band's names for kinds of proposition", () => {
  const since = sinceOf("me", [], [], now);
  const kinds = Object.values(Prop_Type);
  const made = bandItems("t1", { ...empty, props: kinds.map((type, index) => prop(`p${index}`, type, 19)) }, since, "me");

  it("holds an entry for every kind but the unspecified one", () => {
    expect(Object.keys(PROP_KINDS).sort()).toEqual(kinds.filter((type) => type !== Prop_Type.Unspecified).sort());
  });

  it("reads each kind's English from the table, never from its enum text", () => {
    for (const [type, kind] of Object.entries(PROP_KINDS)) {
      const found = made.find((band) => band.key === `prop-${type}`);
      expect(found?.text, type).toBe(kind.page ? `1 ${kind.one} proposed` : undefined);
    }
    expect(made.map((band) => band.text).filter((text) => /[A-Z]/.test(text))).toEqual([]);
  });

  it("links no label to the dashboard, and leaves out a kind with no page of its own", () => {
    expect(made.filter((band) => band.to.endsWith("/topic-dashboard"))).toEqual([]);
    expect(made.map((band) => band.key)).not.toContain(`prop-${Prop_Type.TopicQuestion}`);
    expect(made.map((band) => band.key)).not.toContain(`prop-${Prop_Type.Unspecified}`);
  });
});

describe("a new topic", () => {
  const since = sinceOf(undefined, [], [], now);

  it("has nothing new", () => {
    expect(bandItems("t1", empty, since, undefined)).toEqual([]);
  });
});

describe("the band over reads that have not all arrived", () => {
  const since = sinceOf("me", [], [], now);

  it("leaves out each band count whose read is missing", () => {
    expect(bandItems("t1", { runs: [{ recorded: "2999-01-01T00:00:00Z" } as never] }, since, undefined).map((item) => item.key)).toEqual(["runs"]);
  });
});
