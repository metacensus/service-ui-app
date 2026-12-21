import type { VoteSigned } from "@metacensus/library-api";
import { Vote_Position } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { isNewer, longDate, shortDate, sinceOf } from "./since";

const now = new Date("2026-12-20T12:00:00Z");
const vote = (userId: string, recorded: string, removal = false): VoteSigned =>
  ({ recorded, removal: removal ? { recorded } : undefined, content: { topicId: "t", propId: "p", userId, position: Vote_Position.For } }) as unknown as VoteSigned;

describe("sinceOf", () => {
  it("is the reader's latest standing vote", () => {
    const since = sinceOf("u1", [vote("u1", "2026-12-01T00:00:00Z"), vote("u1", "2026-12-12T09:00:00Z"), vote("u2", "2026-12-18T00:00:00Z"), vote("u1", "2026-12-19T00:00:00Z", true)], [{ id: "u1", joined: "2026-11-01T00:00:00Z" }], now);
    expect(since.label).toBe("Since you last voted · 12 Dec");
    expect(since.at.toISOString()).toBe("2026-12-12T09:00:00.000Z");
  });

  it("is when the reader joined, with no standing vote", () => {
    const since = sinceOf("u1", [vote("u2", "2026-12-18T00:00:00Z")], [{ id: "u1", joined: "2026-11-03T00:00:00Z" }], now);
    expect(since.label).toBe("Since you joined · 3 Nov");
  });

  it("is the last 7 days for a reader who is not a member", () => {
    const since = sinceOf("u9", [], [{ id: "u1", joined: "2026-11-03T00:00:00Z" }], now);
    expect(since.label).toBe("Last 7 days");
    expect(since.at.toISOString()).toBe("2026-12-13T12:00:00.000Z");
    expect(sinceOf(undefined, [], [], now).label).toBe("Last 7 days");
  });

  it("counts a record with no timestamp as not new", () => {
    const since = sinceOf(undefined, [], [], now);
    expect(isNewer("", since)).toBe(false);
    expect(isNewer(undefined, since)).toBe(false);
    expect(isNewer("2026-12-19T00:00:00Z", since)).toBe(true);
  });
});

describe("dates", () => {
  it("read in UTC, with the year only in the long form", () => {
    const date = new Date("2025-12-31T23:30:00Z");
    expect(shortDate(date)).toBe("31 Dec");
    expect(longDate(date)).toBe("31 Dec 2025");
  });
});
