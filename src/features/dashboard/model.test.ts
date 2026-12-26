import { Prop_Type } from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { openOf, recentTopics, type HomeReads } from "./model";

const topic = { id: "t1", name: "Sleep" };
const statement = (id: string) => ({
  id,
  authorId: "u1",
  recorded: "",
  content: { topicId: "t1", type: Prop_Type.Statement, description: "Text." },
});
const read = (data: unknown, isError = false) => ({ data, isPending: data === undefined && !isError, isError, refetch: async () => {} });
const reads = (state: Partial<Record<keyof HomeReads, ReturnType<typeof read>>> = {}) =>
  ({
    props: read([statement("s1"), statement("s2")]),
    myVotes: read([]),
    papers: read([]),
    screening: read([]),
    ...state,
  }) as HomeReads;

describe("openOf", () => {
  it("returns the topic's open lines, with no review line", () => {
    const open = openOf(topic, reads());
    expect(open.lines.map((line) => [line.key, line.count])).toEqual([["statements", 2]]);
    expect(open.lost).toEqual([]);
    expect(open.arriving).toBe(false);
  });

  it("returns no line for a topic with nothing open", () => {
    expect(openOf(topic, reads({ props: read([]) })).lines).toEqual([]);
  });

  it("names the lines a failed read loses, and keeps the lines it did not touch", () => {
    const open = openOf(topic, reads({ papers: read(undefined, true) }));
    expect(open.lines.map((line) => line.key)).toEqual(["statements"]);
    expect(open.lost).toEqual(["unscreened", "screening"]);
    expect(open.arriving).toBe(false);
  });

  it("is arriving while a read is pending", () => {
    const open = openOf(topic, reads({ screening: read(undefined) }));
    expect(open.arriving).toBe(true);
    expect(open.lost).toEqual([]);
  });

  it("retries only the reads that failed", () => {
    const failed = { ...read(undefined, true), refetch: vi.fn() };
    const loaded = { ...read([]), refetch: vi.fn() };
    openOf(topic, reads({ papers: failed, myVotes: loaded })).retry();
    expect(failed.refetch).toHaveBeenCalledOnce();
    expect(loaded.refetch).not.toHaveBeenCalled();
  });
});

describe("recentTopics", () => {
  it("orders recently viewed newest first and drops topics no longer held", () => {
    const topics = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
    expect(recentTopics(["a", "gone", "b"], topics).map((t) => t.id)).toEqual(["b", "a"]);
    expect(recentTopics(undefined, topics)).toEqual([]);
  });
});
