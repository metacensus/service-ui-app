import { ApiError, type Analysis, type AnalysisChatMessage } from "@metacensus/library-api";
import { POLL_MS } from "../run/query";
import { isUnserved } from "@/lib/apiClient";
import { placed, type RunEntry } from "./runs";
import { isAgent, NOT_CONNECTED, replyOf, type AgentReply, type MemberMessage, type Messages, type Quote } from "./seam";

/** One entry of the thread. */
export type Entry =
  | { from: "member"; text: string }
  | { from: "agent"; reply: AgentReply }
  | RunEntry;

/** What an empty thread offers to send, at most three. */
export const SUGGESTIONS = [
  "What does this data set hold?",
  "Which studies can be pooled?",
  "Suggest a model for these studies",
] as const;

export const NOT_SENT = "Your message was not sent. Send it again.";
export const NO_SANDBOX = "Choose a sandbox in the chat's header, then send your message again.";
export const NOT_READ = "The thread could not be read. Reload the page to try again.";

const notSent = (error: unknown) =>
  isUnserved(error)
    ? NOT_CONNECTED
    : error instanceof ApiError && error.failure?.code === "sandbox_required"
      ? NO_SANDBOX
      : NOT_SENT;

const said = (text: string): Entry => ({ from: "agent", reply: { kind: "status", text } });
const entryOf = (message: AnalysisChatMessage): Entry =>
  isAgent(message) ? { from: "agent", reply: replyOf(message) } : { from: "member", text: message.text };

/** A message in flight; a run that started meanwhile follows it. */
type Sending = { text: string };

/** A run of the spec. One started in this tab follows the first `unsent`
 *  unsent entries and the sends in flight then, which have no time to place it
 *  by; the rest place by time among the listed messages. */
type Run = { analysis: Analysis; tab?: { unsent: number; sends: Set<Sending> } };

const runEntry = ({ analysis }: Run): Entry => ({ from: "run", analysis });

/** `working` is true while a reply is due: a send is in flight, or the last
 *  listed message is the member's and no read has failed. */
export type ChatState = { thread: readonly Entry[]; composer: string; working: boolean };

/** The chat's thread and composer, and the one way messages reach the agent:
 *  the pane and the canvas's sections both act through it. The thread is the
 *  spec's messages by seq, then the member's messages the API did not take,
 *  each with the line saying why; it is read again while a message is pending. */
export class ChatThread {
  #messages: Messages;
  #listed = new Map<number, AnalysisChatMessage>();
  #after = 0;
  #sending: Sending[] = [];
  #unsent: Entry[] = [];
  #runs = new Map<string, Run>();
  #failure: string | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #open = false;
  #state: ChatState = { thread: [], composer: "", working: false };
  #listeners = new Set<() => void>();

  constructor(messages: Messages) {
    this.#messages = messages;
  }

  getState = (): ChatState => this.#state;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  /** Reads the thread, and keeps reading it while a message is pending, until `close`. */
  open = () => {
    this.#open = true;
    void this.#read(true);
  };

  close = () => {
    this.#open = false;
    clearTimeout(this.#timer);
    this.#timer = undefined;
  };

  /** Puts a run the member just started in this tab in the thread. */
  started = (analysis: Analysis) => {
    const run = this.#runs.get(analysis.id);
    this.#runs.set(analysis.id, { analysis, tab: run?.tab ?? { unsent: this.#unsent.length, sends: new Set(this.#sending) } });
    this.#set({});
  };

  /** Holds the spec's analyses as they now stand, adding those not yet held. */
  known = (analyses: readonly Analysis[]) => {
    for (const analysis of analyses) this.#runs.set(analysis.id, { ...this.#runs.get(analysis.id), analysis });
    this.#set({});
  };

  /** Puts text in the composer, for the member to edit and send. */
  fill = (composer: string) => this.#set({ composer });

  /** Sends the member's message and clears the composer; an empty message is not sent. */
  send = async (message: string) => {
    const text = message.trim();
    if (text) await this.#ask({ text });
  };

  /** Asks the agent to explain an element of the canvas, whose answer quotes it. */
  explain = (quote: Quote) => this.#ask({ text: `Explain this: “${quote.text}”`, quote });

  async #ask(message: MemberMessage) {
    const sending: Sending = { text: message.text };
    this.#sending.push(sending);
    this.#set({ composer: "" });
    try {
      const sent = await this.#messages.send(message);
      this.#listed.set(sent.seq, sent);
      this.#failure = undefined;
      this.#settled(sending);
    } catch (error) {
      this.#unsent.push({ from: "member", text: message.text }, said(notSent(error)));
      for (const tab of this.#settled(sending)) tab.unsent = this.#unsent.length;
    } finally {
      this.#sending.splice(this.#sending.indexOf(sending), 1);
      this.#set({});
    }
    this.#poll();
  }

  /** Reads the messages after the last read. A first read that finds no agent
   *  connected leaves the thread empty; a later one says so, and any other
   *  failure shows the error state. */
  async #read(first = false) {
    try {
      for (const message of await this.#messages.list(this.#after)) {
        this.#listed.set(message.seq, message);
        this.#after = Math.max(this.#after, message.seq);
      }
    } catch (error) {
      if (!first || !isUnserved(error)) this.#failure = isUnserved(error) ? NOT_CONNECTED : NOT_READ;
    }
    this.#set({});
    this.#poll();
  }

  #ordered() {
    return [...this.#listed.values()].sort((a, b) => a.seq - b.seq);
  }

  /** Lets go of `sending`, no longer in flight, returning the tabs of the runs that followed it. */
  #settled(sending: Sending) {
    return [...this.#runs.values()].flatMap(({ tab }) => (tab?.sends.delete(sending) ? [tab] : []));
  }

  /** The thread's entries in the order the member saw them: the listed
   *  messages with the runs placed among them by time, a run without a start
   *  time shown only if started in this tab, after them; then the unsent
   *  entries, then those in flight, each tab's run after what it followed. */
  #entries(): Entry[] {
    const runs = [...this.#runs.values()];
    const inFlight = (run: Run) => (run.tab?.sends.size ?? 0) > 0;
    const afterUnsent = (run: Run) => !inFlight(run) && (run.tab?.unsent ?? 0) > 0;
    const timed = runs.filter((run) => !inFlight(run) && !afterUnsent(run) && (run.tab || run.analysis.started !== undefined));
    const listed = this.#ordered();
    const slots = placed(listed, timed.map((run) => run.analysis));
    const entries: Entry[] = listed.flatMap((message, i) => [...slots[i]!, entryOf(message)]);
    entries.push(...slots[listed.length]!);
    this.#unsent.forEach((entry, i) => {
      entries.push(entry);
      entries.push(...runs.filter((run) => afterUnsent(run) && run.tab!.unsent === i + 1).map(runEntry));
    });
    entries.push(...this.#sending.map((send): Entry => ({ from: "member", text: send.text })));
    entries.push(...runs.filter(inFlight).map(runEntry));
    return entries;
  }

  #pending() {
    const last = this.#ordered().at(-1);
    return this.#failure === undefined && last !== undefined && !isAgent(last);
  }

  #poll() {
    if (!this.#open || this.#timer || !this.#pending()) return;
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      if (this.#open) void this.#read();
    }, POLL_MS);
  }

  #set(next: Partial<ChatState>) {
    const thread = [...this.#entries(), ...(this.#failure ? [said(this.#failure)] : [])];
    const working = this.#failure === undefined && (this.#sending.length > 0 || this.#pending());
    this.#state = { ...this.#state, thread, working, ...next };
    for (const listener of this.#listeners) listener();
  }
}
