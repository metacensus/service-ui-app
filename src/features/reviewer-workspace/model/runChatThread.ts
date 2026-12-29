import type { RunChatMessage } from "@metacensus/library-api";
import { rateLimitMessage } from "@/lib/apiClient";
import { isUnserved } from "@/lib/failure";
import { POLL_MS } from "@/features/workbench/run/queries";
import { isAgent, type RunMessages } from "../data/runChat";

/** One entry of the thread: the member's words, or the agent's message with its cites and proposal. */
type Entry = { from: "member"; text: string } | { from: "agent"; message: RunChatMessage };

/** What the chat says beside the thread: plainly, and an error only when one happened. */
export type Note = { tone: "info" | "alert"; text: string };

/** The longest wait between reads of a thread whose last message has no answer. */
const MAX_WAIT_MS = 15_000;

export const NOT_CONNECTED = "No agent is connected yet, so it can't answer here. Your message stays in the box.";
export const PENDING = "The agent will answer here.";
export const SENDING = "Sending…";
export const NOT_SENT = "Your message was not sent. Send it again.";
export const NOT_READ = "The conversation could not be read. Reload the page to try again.";

export type ThreadState = { entries: readonly Entry[]; composer: string; note: Note | undefined };

const entryOf = (message: RunChatMessage): Entry =>
  isAgent(message) ? { from: "agent", message } : { from: "member", text: message.text };

/** A send that failed, said as it is: no agent yet, the rate limit, or a message that did not go. */
const refusal = (error: unknown): Note => {
  if (isUnserved(error)) return { tone: "info", text: NOT_CONNECTED };
  const wait = rateLimitMessage(error, "message the agent");
  return wait ? { tone: "info", text: wait } : { tone: "alert", text: NOT_SENT };
};

/**
 * Data's chat thread and composer, over the seam: the member's messages and
 * the agent's answers by `seq`, read after the last read, again while a
 * message waits for its answer. A message the API did not take returns to the
 * composer, with the line saying why.
 */
export class RunChatThread {
  #messages: RunMessages;
  #listed = new Map<number, RunChatMessage>();
  #after = 0;
  #sending: string[] = [];
  #failure: Note | undefined;
  #refused: Note | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #wait = POLL_MS;
  #open = false;
  #state: ThreadState = { entries: [], composer: "", note: undefined };
  #listeners = new Set<() => void>();

  constructor(messages: RunMessages) {
    this.#messages = messages;
    this.#set({});
  }

  getState = (): ThreadState => this.#state;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  /** Reads the thread, and keeps reading it while a message is pending, until `close`. */
  open = () => {
    this.#open = true;
    this.#wait = POLL_MS;
    void this.#read(true);
  };

  close = () => {
    this.#open = false;
    clearTimeout(this.#timer);
    this.#timer = undefined;
  };

  /** Puts text in the composer, for the member to edit and send. */
  fill = (composer: string) => this.#set({ composer });

  /** Sends the composer's message and clears it; an empty message is not sent. */
  send = async () => {
    const text = this.#state.composer.trim();
    if (!text || this.#sending.length > 0) return;
    this.#sending.push(text);
    this.#refused = undefined;
    this.#set({ composer: "" });
    try {
      const sent = await this.#messages.send(text);
      this.#listed.set(sent.seq, sent);
      this.#failure = undefined;
      this.#sending.pop();
      this.#wait = POLL_MS;
      this.#set({});
    } catch (error) {
      this.#sending.pop();
      this.#refused = refusal(error);
      // The text goes back to the box, ahead of anything the member started meanwhile.
      this.#set({ composer: this.#state.composer === "" ? text : `${text}\n${this.#state.composer}` });
      return;
    }
    this.#poll();
  };

  /** Reads the messages after the last read. A first read that finds no agent connected leaves the thread empty; any other failure says so. */
  async #read(first = false) {
    try {
      const fresh = await this.#messages.list(this.#after);
      // An unanswered message is asked after less and less often.
      this.#wait = fresh.length > 0 ? POLL_MS : Math.min(this.#wait * 1.5, MAX_WAIT_MS);
      for (const message of fresh) {
        this.#listed.set(message.seq, message);
        this.#after = Math.max(this.#after, message.seq);
      }
      this.#failure = undefined;
    } catch (error) {
      if (!first || !isUnserved(error)) this.#failure = isUnserved(error) ? { tone: "info", text: NOT_CONNECTED } : { tone: "alert", text: NOT_READ };
    }
    this.#set({});
    this.#poll();
  }

  #ordered() {
    return [...this.#listed.values()].sort((a, b) => a.seq - b.seq);
  }

  /** The member's last message has no answer after it, and the thread can be read. */
  #pending() {
    const last = this.#ordered().at(-1);
    return this.#failure === undefined && last !== undefined && !isAgent(last);
  }

  #poll() {
    if (!this.#open || this.#timer || !this.#pending()) return;
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      if (this.#open) void this.#read();
    }, this.#wait);
  }

  #set(next: Partial<Pick<ThreadState, "composer">>) {
    const entries = [
      ...this.#ordered().map(entryOf),
      ...this.#sending.map((text): Entry => ({ from: "member", text })),
    ];
    const note =
      this.#refused ?? this.#failure ?? (this.#sending.length > 0
        ? { tone: "info" as const, text: SENDING }
        : this.#pending()
          ? { tone: "info" as const, text: PENDING }
          : undefined);
    this.#state = { ...this.#state, ...next, entries, note };
    for (const listener of this.#listeners) listener();
  }
}
