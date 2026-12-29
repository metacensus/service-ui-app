import { ApiError, AnalysisChatMessage_Role, type RunChatMessage } from "@metacensus/library-api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POLL_MS } from "@/features/workbench/run/queries";
import type { RunMessages } from "../data/runChat";
import { NOT_CONNECTED, NOT_READ, NOT_SENT, PENDING, RunChatThread, SENDING } from "./runChatThread";

const message = (seq: number, role: AnalysisChatMessage_Role, text: string): RunChatMessage => ({
  topicId: "t1",
  runId: "r1",
  userId: "u1",
  seq,
  role,
  text,
  cites: [],
  inReplyTo: 0,
});
const mine = (seq: number, text: string) => message(seq, AnalysisChatMessage_Role.Member, text);
const agents = (seq: number, text: string) => message(seq, AnalysisChatMessage_Role.Agent, text);

const refused = (status: number, code: string, headers?: Headers) =>
  new ApiError("POST", "/topic/t1/run/r1/message", status, JSON.stringify({ error: "x", code }), headers);

const server = (held: RunChatMessage[] = []) => {
  const list = vi.fn(async (after: number) => held.filter((m) => m.seq > after));
  const send = vi.fn(async (text: string) => {
    const sent = mine(held.length + 1, text);
    held.push(sent);
    return sent;
  });
  return { held, messages: { list, send } satisfies RunMessages };
};

describe("Data's chat thread", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("lists the member's own conversation by seq, each by its role", async () => {
    const chat = new RunChatThread(server([mine(1, "Which papers report n?"), agents(2, "Three do.")]).messages);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    expect(chat.getState().entries.map((e) => [e.from, e.from === "member" ? e.text : e.message.text])).toEqual([
      ["member", "Which papers report n?"],
      ["agent", "Three do."],
    ]);
    chat.close();
  });

  it("shows a sent message at once, says the agent will answer, and reads after it until the agent does", async () => {
    const { held, messages } = server();
    const chat = new RunChatThread(messages);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    chat.fill("Pool?");
    const sent = chat.send();
    expect(chat.getState()).toMatchObject({ composer: "", note: { tone: "info", text: SENDING } });
    expect(chat.getState().entries).toEqual([{ from: "member", text: "Pool?" }]);
    await sent;

    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(messages.list).toHaveBeenLastCalledWith(0);
    held.push(agents(2, "Three can."));
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(messages.list).toHaveBeenLastCalledWith(1);
    expect(chat.getState().note).toBeUndefined();

    const reads = messages.list.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(messages.list).toHaveBeenCalledTimes(reads);
    chat.close();
  });

  it("does not send an empty message", async () => {
    const { messages } = server();
    const chat = new RunChatThread(messages);
    chat.fill("   ");
    await chat.send();
    expect(messages.send).not.toHaveBeenCalled();
  });

  it.each([
    [501, "unimplemented"],
    [503, "unavailable"],
  ])("a %i says no agent is connected, keeps the typed text, and is no error", async (status, code) => {
    const failure = refused(status, code);
    const chat = new RunChatThread({ list: () => Promise.reject(failure), send: () => Promise.reject(failure) });
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    expect(chat.getState()).toMatchObject({ entries: [], note: undefined });
    chat.fill("Which papers report n?");
    await chat.send();
    expect(chat.getState()).toMatchObject({
      entries: [],
      composer: "Which papers report n?",
      note: { tone: "info", text: NOT_CONNECTED },
    });
  });

  it("a 429 says to wait, in the app's words, and keeps the text", async () => {
    const limited = refused(429, "rate_limited", new Headers({ "Retry-After": "30" }));
    const chat = new RunChatThread({ list: async () => [], send: () => Promise.reject(limited) });
    chat.fill("Again?");
    await chat.send();
    expect(chat.getState()).toMatchObject({
      composer: "Again?",
      note: { tone: "info", text: "Too many attempts to message the agent: the rate limit is reached. Try again in 30 seconds." },
    });
  });

  it("any other failure to send is an error that keeps the text; a later send clears it", async () => {
    const send = vi.fn().mockRejectedValueOnce(refused(422, "invalid_content")).mockResolvedValue(mine(1, "Hello"));
    const chat = new RunChatThread({ list: async () => [], send });
    chat.fill("Hello");
    await chat.send();
    expect(chat.getState()).toMatchObject({ composer: "Hello", note: { tone: "alert", text: NOT_SENT } });
    await chat.send();
    expect(chat.getState().note).toMatchObject({ tone: "info", text: PENDING });
    expect(chat.getState().composer).toBe("");
  });

  it("returns the refused text ahead of what the member typed meanwhile", async () => {
    let fail: (error: unknown) => void = () => undefined;
    const chat = new RunChatThread({ list: async () => [], send: () => new Promise((_, reject) => (fail = reject)) });
    chat.fill("First");
    const sending = chat.send();
    chat.fill("Second");
    fail(refused(503, "unavailable"));
    await sending;
    expect(chat.getState().composer).toBe("First\nSecond");
  });

  it("shows the error state when a later read fails", async () => {
    const list = vi.fn().mockResolvedValueOnce([]).mockRejectedValue(refused(500, "internal"));
    const chat = new RunChatThread({ list, send: async (text) => mine(1, text) });
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    chat.fill("Hello");
    await chat.send();
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(chat.getState().note).toMatchObject({ tone: "alert", text: NOT_READ });
    chat.close();
  });

  it("reads an unanswered thread less and less often", async () => {
    const list = vi.fn(async () => []);
    const chat = new RunChatThread({ list, send: async (text) => mine(1, text) });
    chat.open();
    await vi.advanceTimersByTimeAsync(0);
    chat.fill("Hello");
    await chat.send();
    await vi.advanceTimersByTimeAsync(POLL_MS);
    const first = list.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(list.mock.calls.length).toBe(first);
    chat.close();
  });
});
