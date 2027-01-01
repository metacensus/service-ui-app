import { ApiError } from "@metacensus/library-api";

import { SIGNED_OUT_WAY_ON } from "@/lib/session";

/** Each way adding a key stops short of done. */
export type Stop = "expired" | "used" | "onAccount" | "accountGone" | "signedOut" | "halfway" | "unsupported" | "cancelled" | "declined";

/**
 * A stop's notice: `refused` is red, for what the server or the browser refused; `stopped` is the caution tone, for
 * what the person or a lost prompt stopped.
 */
export type StopCopy = { tone: "refused" | "stopped"; title: string; body: string };

/** What each stop says. Every sentence names what the person does, never a kind of device. */
export const stops: Record<Stop, StopCopy> = {
  expired: {
    tone: "refused",
    title: "This request has expired",
    body: "Nothing was added. Start again from a device that's signed in to the account.",
  },
  used: {
    tone: "refused",
    title: "This link was already used",
    body: "Each link adds one key. Start again from a device that's signed in to the account.",
  },
  onAccount: { tone: "stopped", title: "Your key is on your account", body: "Log in with it to use the account here." },
  accountGone: { tone: "refused", title: "This account no longer exists", body: "Nothing was added." },
  // Refused, where the log-in page's notice for the same end is caution: here the server refused this renewal.
  signedOut: {
    tone: "refused",
    title: "You were signed out",
    body: `Nothing was added. ${SIGNED_OUT_WAY_ON}`,
  },
  halfway: {
    tone: "stopped",
    title: "Your key is made but not on your account yet",
    body: "Try again to finish adding it.",
  },
  unsupported: {
    tone: "refused",
    title: "This browser can't make passkeys",
    body: "Update it, or open the link in another browser.",
  },
  cancelled: { tone: "stopped", title: "You stopped adding this key", body: "The key this browser made goes unused." },
  declined: { tone: "stopped", title: "You didn't add a key", body: "Nothing was added, and no key was made." },
};

/** A refusal from the key-request routes: its status and the code its body names. */
export type Refusal = { status: number; code?: string };

/** The refusal an API failure is, or none for a failure that never reached the API. */
export const refusalOf = (error: unknown): Refusal | undefined =>
  error instanceof ApiError ? { status: error.status, code: error.failure?.code } : undefined;

/**
 * The stop a refusal is, or none for a failure the screen states and lets the person retry, such as a possession the
 * server could not verify. A 404 is the request gone, expired or never answered, unless it names the account; a 409 is
 * the key already on the account when it names it, and otherwise a request, a key or a session already taken; a session
 * secret the request was not posted with is the request taken by another device; a 401 on a renewal is this device
 * signed out, its key removed alone or with its account.
 */
export function stopOf({ status, code }: Refusal): Stop | undefined {
  if (status === 404) return code === "account_not_found" ? "accountGone" : "expired";
  if (status === 409) return code === "key_on_account" ? "onAccount" : "used";
  if (status === 401 && code === "unauthenticated") return "used";
  if (status === 401 && code === "account_gone") return "signedOut";
  return undefined;
}
