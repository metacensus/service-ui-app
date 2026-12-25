import { Prop_Type } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { openLines } from "@/features/topic-dashboard/model/open";
import { openOf, recentTopics, type HomeRead } from "./model";

const topic = { id: "t1", name: "Sleep" };
const statement = (id: string, description = "Text.") => ({
  id,
  authorId: "u1",
  recorded: "",
  content: { topicId: "t1", type: Prop_Type.Statement, description },
});
const none = new Set<HomeRead>();
const records = { props: [statement("s1"), statement("s2")], myVotes: [], papers: [], screening: [] };

describe("openOf", () => {
  it("returns the lines openLines builds from its records, with no review line", () => {
    const open = openOf(topic, records, none);
    expect(open.lines).toEqual(openLines("t1", { ...records, review: undefined }));
    expect(open.lines.map((line) => line.key)).toEqual(["statements"]);
    expect(open.lines[0]?.count).toBe(2);
    expect(open.lost).toEqual([]);
    expect(open.arriving).toBe(false);
  });

  it("returns no line for a topic with nothing open", () => {
    const open = openOf(topic, { ...records, props: [] }, none);
    expect(open.lines).toEqual([]);
    expect(open.arriving).toBe(false);
  });

  it("names the lines a failed read loses, and keeps the lines it did not touch", () => {
    const open = openOf(topic, { ...records, papers: undefined }, new Set<HomeRead>(["papers"]));
    expect(open.lines.map((line) => line.key)).toEqual(["statements"]);
    expect(open.lost.map(({ key }) => key)).toEqual(["unscreened", "screening"]);
    expect(open.arriving).toBe(false);
  });

  it("is arriving while a read is pending, and never waits on review", () => {
    const open = openOf(topic, { ...records, screening: undefined }, none);
    expect(open.arriving).toBe(true);
    expect(open.lost).toEqual([]);
    expect(openOf(topic, records, none).arriving).toBe(false);
  });
});

describe("recentTopics", () => {
  it("orders recently viewed newest first and drops topics no longer held", () => {
    const topics = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
    expect(recentTopics(["a", "gone", "b"], topics).map((t) => t.id)).toEqual(["b", "a"]);
    expect(recentTopics(undefined, topics)).toEqual([]);
  });
});
