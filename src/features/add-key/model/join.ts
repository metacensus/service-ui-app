import { type PasskeyError, passkeyReasons } from "@/lib/passkey";

import type { AddKeyLink } from "./link";
import { type Refusal, type Stop, stopOf } from "./stops";

/** The account a link adds a key to, as its preview names it: the email masked. */
export type Account = { name: string; email: string };

/** A key this device made, kept in the form that signs with it again: its credential id, base64url, and public key. */
export type KeptKey = { credentialId: string; publicKey: string };

/**
 * What the device being added keeps across a reload or Back: the request, the key once it is made, the session secret
 * that trades it for a session from just before it is first posted with when it was minted, and when the request
 * expires once posted.
 */
export type JoinPending = AddKeyLink & { key?: KeptKey; secret?: string; minted?: string; expires?: string };

/**
 * Where the device being added stands. It reads whose account the link names, asks whether to add a key to it, makes
 * the key and signs for it (two prompts), posts the request, then waits for the signed-in device to approve it.
 */
export type JoinState =
  | { at: "reading"; link: AddKeyLink; key?: KeptKey; secret?: string; minted?: string; failed?: string }
  | {
      at: "ask";
      link: AddKeyLink;
      account: Account;
      key?: KeptKey;
      secret?: string;
      minted?: string;
      prompting: boolean;
      held?: boolean;
      failed?: string;
      note?: string;
    }
  | { at: "waiting"; link: AddKeyLink; key: KeptKey; secret: string; expires: string; failed?: string }
  | { at: "done" }
  | { at: "stopped"; stop: Stop; link?: AddKeyLink; account?: Account; key?: KeptKey; secret?: string; minted?: string };

/**
 * What moves it. `read` is the account the link names; `prompting` a press that opens the next prompt; `made` the
 * first prompt's key; `minted` the session secret and when it was minted, kept before its verifier is first posted, so a
 * post whose answer was lost is retried with the same one; `posted` the request posted with the key's signature;
 * `held` a press's trade held until a refusal for rate's Retry-After passes; `approved` the request traded for a session; `onAccount` the key found on the account with no session to trade for
 * it; `refused` a refusal from the key-request routes; `failed` a failure to state and retry;
 * `cancel` the person's Cancel; `retry` Try again, from a read that failed or a stop that kept the key.
 */
export type JoinEvent =
  | { type: "read"; account: Account }
  | { type: "prompting" }
  | { type: "made"; key: KeptKey }
  | { type: "minted"; secret: string; minted: string }
  | { type: "posted"; secret: string; expires: string }
  | { type: "promptFailed"; reason: PasskeyError["reason"] }
  | { type: "held" }
  | { type: "approved" }
  | { type: "onAccount" }
  | { type: "refused"; refusal: Refusal; message: string }
  | { type: "failed"; message: string }
  | { type: "cancel" }
  | { type: "retry" };

/**
 * Where a link opens. A tab that posted this request returns to waiting; one that made a key for it and was reloaded
 * before the post answered reads the account again holding the key and its secret; any other reads it afresh.
 */
export function joinStart(link: AddKeyLink, kept?: JoinPending): JoinState {
  if (!kept || kept.id !== link.id || kept.userId !== link.userId || kept.userHandle !== link.userHandle) return { at: "reading", link };
  const { key, secret, minted, expires } = kept;
  if (key && secret && expires) return { at: "waiting", link, key, secret, expires };
  return { at: "reading", link, key, secret: key && secret, minted: key && secret && minted };
}

/** The signatures "Add the key" makes: the new key's possession of itself. Making the key signs nothing. */
export const JOIN_SIGNATURES = 1;

/** Prompts still to come on this device: the key, then its signature. */
export const promptsLeft = (state: Extract<JoinState, { at: "ask" }>): number => (state.key ? 1 : 2);

export function join(state: JoinState, event: JoinEvent): JoinState {
  if (state.at === "done" || (state.at === "stopped" && state.stop !== "halfway")) return state;
  const link = "link" in state ? state.link : undefined;
  const key = "key" in state ? state.key : undefined;
  const account = "account" in state ? state.account : undefined;
  switch (event.type) {
    case "read":
      return state.at === "reading"
        ? { at: "ask", link: state.link, account: event.account, key: state.key, secret: state.secret, minted: state.minted, prompting: false }
        : state;
    case "prompting":
      return state.at === "ask" ? { ...state, prompting: true, held: undefined, failed: undefined, note: undefined } : state;
    case "held":
      return state.at === "ask" && state.prompting ? { ...state, held: true } : state;
    case "made":
      return state.at === "ask" ? { ...state, key: event.key } : state;
    case "minted":
      return state.at === "ask" && state.key ? { ...state, secret: event.secret, minted: event.minted } : state;
    case "posted":
      return state.at === "ask" && state.key
        ? { at: "waiting", link: state.link, key: state.key, secret: event.secret, expires: event.expires }
        : state;
    case "promptFailed":
      if (state.at !== "ask") return state;
      if (event.reason === "unsupported") return { at: "stopped", stop: "unsupported", link, account };
      // A key made and not yet signed for is the stop that keeps it, for Try again.
      if (state.key) return { at: "stopped", stop: "halfway", link, account, key: state.key, secret: state.secret, minted: state.minted };
      // A prompt the person dismissed is their choice, said plainly; any other is a failure.
      return event.reason === "cancelled"
        ? { ...state, prompting: false, note: passkeyReasons.cancelled }
        : { ...state, prompting: false, failed: passkeyReasons[event.reason] };
    case "approved":
      return state.at === "waiting" || state.at === "ask" ? { at: "done" } : state;
    case "onAccount":
      return state.at === "ask" || state.at === "waiting" ? { at: "stopped", stop: "onAccount", link, account, key } : state;
    case "refused": {
      const stop = stopOf(event.refusal);
      if (stop) return { at: "stopped", stop, link, account, key };
      return failing(state, event.message);
    }
    case "failed":
      return failing(state, event.message);
    case "cancel":
      // A cancel before the key is made leaves nothing behind; one after it leaves the key unused.
      return { at: "stopped", stop: key ? "cancelled" : "declined", link, account, key };
    case "retry":
      if (state.at === "reading") return { ...state, failed: undefined };
      return state.at === "stopped" && state.stop === "halfway" && state.link && state.account
        ? { at: "ask", link: state.link, account: state.account, key: state.key, secret: state.secret, minted: state.minted, prompting: false }
        : state;
  }
}

/** A failure that stops nothing, stated where it happened: the read, the press, or the trade, which the next poll tries again. */
function failing(state: JoinState, message: string): JoinState {
  switch (state.at) {
    case "reading":
    case "waiting":
      return { ...state, failed: message };
    case "ask":
      return { ...state, prompting: false, failed: message };
    default:
      return state;
  }
}

/** The session secret a state holds, with when it was minted, as it is kept. */
const secretOf = ({ secret, minted }: { secret?: string; minted?: string }): Pick<JoinPending, "secret" | "minted"> =>
  secret ? { secret, ...(minted && { minted }) } : {};

/**
 * What to keep in session storage for a state: the request and key once the key is made, with the secret and its mint
 * time once minted and the expiry once posted; nothing once it ends, but for the stop that keeps the key; and no change
 * while reading or before the key.
 */
export function joinKept(state: JoinState): JoinPending | null | undefined {
  switch (state.at) {
    case "reading":
      return undefined;
    case "ask":
      return state.key ? { ...state.link, key: state.key, ...secretOf(state) } : undefined;
    case "waiting":
      return { ...state.link, key: state.key, secret: state.secret, expires: state.expires };
    case "done":
      return null;
    case "stopped":
      return state.stop === "halfway" && state.link && state.key
        ? { ...state.link, key: state.key, ...secretOf(state) }
        : null;
  }
}
