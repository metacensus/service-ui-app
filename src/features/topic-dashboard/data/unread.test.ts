import { describe, expect, it, vi } from "vitest";
import type { LineKey, OpenRecords } from "../model/open";
import type { Read } from "./read";
import { unreadLines } from "./unread";

const read = (state: Partial<Read> = {}): Read => ({ isPending: false, isFetching: false, isError: false, refetch: vi.fn(), ...state });
const failed = () => read({ isError: true });
const pending = () => read({ isPending: true });
const keys: LineKey[] = ["statements", "unscreened", "screening", "review"];

describe("unreadLines", () => {
  it("loses the lines whose record is missing behind a failed read, and no other", () => {
    const { lost, arriving } = unreadLines(keys, { props: [], myVotes: [], screening: [], review: null }, { papers: failed(), props: read() });
    expect(lost).toEqual(["unscreened", "screening"]);
    expect(arriving).toBe(false);
  });

  it("is arriving while a line waits on a read that has not failed", () => {
    const { lost, arriving } = unreadLines(keys, { props: [], myVotes: [], papers: [], review: null }, { screening: pending() });
    expect(lost).toEqual([]);
    expect(arriving).toBe(true);
  });

  it("counts a null review, a topic with no run, as arrived", () => {
    const records: Partial<OpenRecords> = { props: [], myVotes: [], papers: [], screening: [], review: null };
    expect(unreadLines(keys, records, {})).toMatchObject({ lost: [], arriving: false });
  });

  it("does not retry a failed read whose line still has its records", () => {
    const papers = failed();
    const props = failed();
    const { lost, retry } = unreadLines(["unscreened", "statements"], { props: [], myVotes: [] }, { papers, props, myVotes: read(), screening: read() });
    expect(lost).toEqual(["unscreened"]);
    retry(lost)();
    expect(papers.refetch).toHaveBeenCalledOnce();
    expect(props.refetch).not.toHaveBeenCalled();
  });

  it("retries only the failed reads of the lines it is given", () => {
    const papers = failed();
    const props = failed();
    const myVotes = read();
    const { retry } = unreadLines(keys, {}, { papers, props, myVotes });
    retry(["unscreened"])();
    expect(papers.refetch).toHaveBeenCalledOnce();
    expect(props.refetch).not.toHaveBeenCalled();
    expect(myVotes.refetch).not.toHaveBeenCalled();
  });
});
