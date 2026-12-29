import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Analysis_Status, type Analysis, type AnalysisChatMessage } from "@metacensus/library-api";
import { codedFailure } from "@/test/codedFailure";
import { agentMessage as agents, FixtureBuilder, memberMessage as mine, minute } from "../fake/fixtures";
import { POLL_MS } from "../run/queries";
import { NOT_CONNECTED, type Messages } from "./seam";
import { ChatThread, NO_SANDBOX, NOT_READ, NOT_SENT } from "./thread";

const URL = "/api/topic/t1/analysis-spec/as1/message";
const said = (text: string) => ({ from: "agent", reply: { kind: "text", text } });
const failed = (text: string) => ({ from: "agent", reply: { kind: "status", text } });

/** Messages over a server that holds `held`, answering each list from its `after`. */
const server = (held: AnalysisChatMessage[] = []) => {
  const list = vi.fn(async (after: number) => held.filter((m) => m.seq > after));
  const send = vi.fn(async ({ text }: { text: string }) => {
    const sent = mine(held.length + 1, text);
    held.push(sent);
    return sent;
  });
  return { held, messages: { list, send } satisfies Messages };
};

const [running] = new FixtureBuilder().spec("as1").analysis("a1", "as1", "Running").build().analyses;
const startedAt = (at: number, more: Partial<Analysis> = {}): Analysis => ({ ...running!, started: minute(at), recorded: minute(at), ...more });

describe("the chat thread", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("lists the spec's messages by seq, each by its role", async () => {
    const { messages } = server([mine(1, "Pool?"), agents(2, "Yes.")]);
    const chat = new ChatThread(messages);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    expect(chat.getState().thread).toEqual([{ from: "member", text: "Pool?" }, said("Yes.")]);
    chat.close();
  });

  it("shows a sent message at once, pending, and reads again after it until the agent answers", async () => {
    const { held, messages } = server();
    const chat = new ChatThread(messages);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    const sent = chat.send("Pool?");
    expect(chat.getState()).toEqual({ thread: [{ from: "member", text: "Pool?" }], composer: "", working: true });
    await sent;

    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(messages.list).toHaveBeenLastCalledWith(0);
    expect(chat.getState().thread).toEqual([{ from: "member", text: "Pool?" }]);
    expect(chat.getState().working).toBe(true);

    held.push(agents(2, "Three can."));
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(messages.list).toHaveBeenLastCalledWith(1);
    expect(chat.getState().thread).toEqual([{ from: "member", text: "Pool?" }, said("Three can.")]);
    expect(chat.getState().working).toBe(false);

    const reads = messages.list.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(messages.list).toHaveBeenCalledTimes(reads);
    chat.close();
  });

  it("keeps the not-connected line on a 501 or 503, and leaves the thread empty when only the first read meets one", async () => {
    for (const status of [501, 503]) {
      const failure = codedFailure("POST", URL, status, status === 501 ? "unimplemented" : "unavailable");
      const chat = new ChatThread({ list: () => Promise.reject(failure), send: () => Promise.reject(failure) });
      chat.open();
      await vi.runOnlyPendingTimersAsync();
      expect(chat.getState().thread).toEqual([]);
      await chat.send("Hello");
      expect(chat.getState().thread).toEqual([{ from: "member", text: "Hello" }, failed(NOT_CONNECTED)]);
    }
  });

  it("shows the error state on any other failure, to send or to read", async () => {
    const failure = codedFailure("POST", URL, 422, "invalid_content");
    const sending = new ChatThread({ list: async () => [], send: () => Promise.reject(failure) });
    await sending.send("Hello");
    expect(sending.getState().thread).toEqual([{ from: "member", text: "Hello" }, failed(NOT_SENT)]);
    expect(sending.getState().working).toBe(false);

    const reading = new ChatThread({ list: () => Promise.reject(codedFailure("GET", URL, 500)), send: vi.fn() });
    reading.open();
    await vi.runOnlyPendingTimersAsync();
    expect(reading.getState().thread).toEqual([failed(NOT_READ)]);
    expect(reading.getState().working).toBe(false);
  });

  it("asks for a sandbox when the spec names none", async () => {
    const chat = new ChatThread({ list: async () => [], send: () => Promise.reject(codedFailure("POST", URL, 409, "sandbox_required")) });
    await chat.send("Hello");
    expect(chat.getState().thread).toEqual([{ from: "member", text: "Hello" }, failed(NO_SANDBOX)]);
  });

  it("opens a fresh spec's thread empty and takes a message before any part of the question is set", async () => {
    const { messages, held } = server();
    const chat = new ChatThread(messages);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    expect(chat.getState().thread).toEqual([]);
    await chat.send("What does this data set hold?");
    expect(held.map((m) => m.text)).toEqual(["What does this data set hold?"]);
    expect(chat.getState().thread).toEqual([{ from: "member", text: "What does this data set hold?" }]);
  });

  it("places a started run after the messages recorded before it started, and before those recorded later", async () => {
    const { held, messages } = server([mine(1, "Pool?"), agents(2, "Yes.")]);
    const chat = new ChatThread(messages);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    const analysis = startedAt(2.5);
    chat.started(analysis);
    expect(chat.getState().thread).toEqual([{ from: "member", text: "Pool?" }, said("Yes."), { from: "run", analysis }]);

    await chat.send("And now?");
    held.push(agents(4, "Same."));
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(chat.getState().thread).toEqual([
      { from: "member", text: "Pool?" },
      said("Yes."),
      { from: "run", analysis },
      { from: "member", text: "And now?" },
      said("Same."),
    ]);
    chat.close();
  });

  it("places a run after a message that failed to send, and after one still in flight", async () => {
    const analysis = startedAt(2);
    const run = { from: "run", analysis };
    const failing = new ChatThread({ list: async () => [], send: () => Promise.reject(codedFailure("POST", URL, 500)) });
    await failing.send("Hello");
    failing.started(analysis);
    failing.known([analysis]);
    expect(failing.getState().thread).toEqual([{ from: "member", text: "Hello" }, failed(NOT_SENT), run]);

    let settle: (message: AnalysisChatMessage) => void = () => undefined;
    const slow = new ChatThread({ list: async () => [], send: () => new Promise((resolve) => (settle = resolve)) });
    const sending = slow.send("Pool?");
    slow.started(analysis);
    slow.known([analysis]);
    expect(slow.getState().thread).toEqual([{ from: "member", text: "Pool?" }, run]);
    settle(mine(1, "Pool?"));
    await sending;
    expect(slow.getState().thread).toEqual([{ from: "member", text: "Pool?" }, run]);
  });

  it("shows a run started before the first read returns at once, and after the messages that read lists", async () => {
    const { messages } = server([mine(1, "Pool?"), agents(2, "Yes.")]);
    const chat = new ChatThread(messages);
    const analysis = startedAt(3);
    const run = { from: "run", analysis };
    chat.started(analysis);
    expect(chat.getState().thread).toEqual([run]);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    expect(chat.getState().thread).toEqual([{ from: "member", text: "Pool?" }, said("Yes."), run]);
    chat.close();
  });

  it("keeps a run started before the first read returns above a message sent before it returns, and shows it when the read fails", async () => {
    const analysis = startedAt(2.5);
    const run = { from: "run", analysis };
    let release: (messages: AnalysisChatMessage[]) => void = () => undefined;
    const chat = new ChatThread({ list: () => new Promise((resolve) => (release = resolve)), send: async ({ text }) => mine(3, text) });
    chat.open();
    chat.started(analysis);
    await chat.send("Pool?");
    expect(chat.getState().thread).toEqual([run, { from: "member", text: "Pool?" }]);
    release([mine(1, "Earlier"), agents(2, "Hi.")]);
    await vi.runOnlyPendingTimersAsync();
    expect(chat.getState().thread.slice(0, 4)).toEqual([{ from: "member", text: "Earlier" }, said("Hi."), run, { from: "member", text: "Pool?" }]);
    chat.close();

    const failing = new ChatThread({ list: () => Promise.reject(codedFailure("GET", URL, 500)), send: vi.fn() });
    failing.started(analysis);
    failing.open();
    await vi.runOnlyPendingTimersAsync();
    expect(failing.getState().thread).toEqual([run, failed(NOT_READ)]);
    failing.close();
  });

  it("places the runs a fresh load lists by their start, and shows none that has no start", async () => {
    const { messages } = server([mine(1, "Pool?"), agents(2, "Yes.")]);
    const chat = new ChatThread(messages);
    const analysis = startedAt(1.5);
    chat.known([analysis, { ...running!, id: "a0" }]);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    expect(chat.getState().thread).toEqual([{ from: "member", text: "Pool?" }, { from: "run", analysis }, said("Yes.")]);
    chat.close();
  });

  it("shows one block for a run started here that the shelf also lists, and its end where it ended", async () => {
    const { messages } = server([mine(1, "Pool?"), agents(2, "Yes.")]);
    const chat = new ChatThread(messages);
    chat.open();
    await vi.runOnlyPendingTimersAsync();
    chat.started(startedAt(1.5));
    chat.known([startedAt(1.5)]);
    expect(chat.getState().thread.filter((entry) => entry.from === "run")).toHaveLength(1);

    const finished = startedAt(1.5, { status: Analysis_Status.Complete, recorded: minute(2.5) });
    chat.known([finished]);
    expect(chat.getState().thread).toEqual([
      { from: "member", text: "Pool?" },
      { from: "run", analysis: finished },
      said("Yes."),
      { from: "ended", analysis: finished },
    ]);
    chat.close();
  });

  it("sends nothing empty", async () => {
    const { messages } = server();
    const chat = new ChatThread(messages);
    chat.fill("   ");
    await chat.send(chat.getState().composer);
    expect(messages.send).not.toHaveBeenCalled();
  });
});
