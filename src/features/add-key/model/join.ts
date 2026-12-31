import { type PasskeyError, passkeyReasons } from "@/lib/passkey";

import type { AddKeyLink } from "./link";
import { type Refusal, type Stop, stopOf } from "./stops";

/** The account a link adds a key to, as the request names it. */
type Account = { name: string; email: string };

/** What the device being added keeps across a reload or Back: the request, and the key it made for it. */
export type JoinPending = AddKeyLink & { keyRef: string };

/**
 * Where the device being added stands. It reads the request, asks whether to add a key to the account it names,
 * makes the key and signs for it (two prompts), then waits for the signed-in device to approve.
 */
export type JoinState =
  | { at: "reading"; link: AddKeyLink }
  | { at: "ask"; link: AddKeyLink; account: Account; keyRef?: string; prompting: boolean; failed?: string }
  | { at: "waiting"; link: AddKeyLink; keyRef: string }
  | { at: "done" }
  | { at: "stopped"; stop: Stop; link?: AddKeyLink; account?: Account; keyRef?: string };

/**
 * What moves it. `read` is the request found open; `prompting` a press that opens the next prompt; `made` the first
 * prompt's key, by its credential id; `proved` the second prompt's signature posted with the key; `approved` the key on
 * the account; `refused` a refusal from the key-request routes; `failed` a failure to state and retry; `cancel` the
 * person's Cancel; `retry` Try again from a stop that kept the key.
 */
export type JoinEvent =
  | { type: "read"; account: Account }
  | { type: "prompting" }
  | { type: "made"; keyRef: string }
  | { type: "proved" }
  | { type: "promptFailed"; reason: PasskeyError["reason"] }
  | { type: "approved" }
  | { type: "refused"; refusal: Refusal; message: string }
  | { type: "failed"; message: string }
  | { type: "cancel" }
  | { type: "retry" };

/** Where a link opens: back to waiting when this tab already made a key for this request, else reading it. */
export const joinStart = (link: AddKeyLink, kept?: JoinPending): JoinState =>
  kept && kept.id === link.id && kept.userId === link.userId ? { at: "waiting", link, keyRef: kept.keyRef } : { at: "reading", link };

/** The signatures "Add the key" makes: the new key's possession of itself. Making the key signs nothing. */
export const JOIN_SIGNATURES = 1;

/** Prompts still to come on this device: the key, then its signature. */
export const promptsLeft = (state: Extract<JoinState, { at: "ask" }>): number => (state.keyRef ? 1 : 2);

export function join(state: JoinState, event: JoinEvent): JoinState {
  if (state.at === "done" || (state.at === "stopped" && state.stop !== "halfway")) return state;
  const link = "link" in state ? state.link : undefined;
  const keyRef = "keyRef" in state ? state.keyRef : undefined;
  const account = "account" in state ? state.account : undefined;
  switch (event.type) {
    case "read":
      return state.at === "reading" ? { at: "ask", link: state.link, account: event.account, prompting: false } : state;
    case "prompting":
      return state.at === "ask" ? { ...state, prompting: true, failed: undefined } : state;
    case "made":
      return state.at === "ask" ? { ...state, keyRef: event.keyRef } : state;
    case "proved":
      return state.at === "ask" && state.keyRef ? { at: "waiting", link: state.link, keyRef: state.keyRef } : state;
    case "promptFailed":
      if (state.at !== "ask") return state;
      if (event.reason === "unsupported") return { at: "stopped", stop: "unsupported", link, account };
      // A key made and not yet signed for is the stop that keeps it, for Try again.
      if (state.keyRef) return { at: "stopped", stop: "halfway", link, account, keyRef: state.keyRef };
      return { ...state, prompting: false, failed: passkeyReasons[event.reason] };
    case "approved":
      return state.at === "waiting" ? { at: "done" } : state;
    case "refused": {
      const stop = stopOf(event.refusal);
      if (stop) return { at: "stopped", stop, link, account, keyRef };
      return state.at === "ask" ? { ...state, prompting: false, failed: event.message } : state;
    }
    case "failed":
      return state.at === "ask" ? { ...state, prompting: false, failed: event.message } : state;
    case "cancel":
      // A cancel before the key is made leaves nothing behind; one after it leaves the key unused.
      return { at: "stopped", stop: keyRef ? "cancelled" : "declined", link, account, keyRef };
    case "retry":
      return state.at === "stopped" && state.stop === "halfway" && state.link && state.account
        ? { at: "ask", link: state.link, account: state.account, keyRef: state.keyRef, prompting: false }
        : state;
  }
}

/** What to keep in session storage for a state: the request and key while waiting, nothing once it ends, and no change between. */
export const joinKept = (state: JoinState): JoinPending | null | undefined =>
  state.at === "waiting" ? { ...state.link, keyRef: state.keyRef } : state.at === "done" || state.at === "stopped" ? null : undefined;
