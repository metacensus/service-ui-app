import type { ProtocolRegistrationSigned } from "@metacensus/library-api";

import type { Protocol } from "./protocol";

/** The registrations, newest first, the list itself untouched. */
export const newestFirst = (list: readonly ProtocolRegistrationSigned[]): ProtocolRegistrationSigned[] =>
  [...list].reverse();

/** The registration that stands: the last one still holding its content, as the list runs oldest first. */
export function standing(list: readonly ProtocolRegistrationSigned[]): ProtocolRegistrationSigned | undefined {
  return newestFirst(list).find((registration) => !registration.removal);
}

/** Whether two drafts hold the same sections, in the same order. */
export const sameSections = (a: Protocol, b: Protocol): boolean =>
  JSON.stringify(a.sections) === JSON.stringify(b.sections);

/**
 * The saved draft against the standing registration: `matches` when its fingerprint is the one registered,
 * `edited` since the standing one's `at`, or `unregistered` when none stands.
 */
export type RegistrationStatus =
  | { kind: "unregistered" }
  | { kind: "matches"; at?: string }
  | { kind: "edited"; at?: string };

export function statusOf(shown: string, current: ProtocolRegistrationSigned | undefined): RegistrationStatus {
  if (!current) return { kind: "unregistered" };
  return { kind: current.content?.protocolSha256 === shown ? "matches" : "edited", at: current.recorded };
}

/** What the registrations read is doing: loading, not served, failed, or read. */
export type ListState = "pending" | "unserved" | "error" | "read";

/** Why Register this version is off, or `undefined` when it may be pressed. */
export function registerBlock({
  list,
  dirty,
  shown,
  standingSha,
}: {
  list: ListState;
  dirty: boolean;
  shown: string | undefined;
  standingSha: string | undefined;
}): string | undefined {
  if (list === "pending") return "Reading the registrations…";
  if (list === "unserved") return "Registering protocols is not available yet.";
  if (list === "error") return "The registrations did not load.";
  if (dirty) return "Save the draft first: a registration signs the draft as saved.";
  if (shown === undefined) return "Reading the draft…";
  if (shown === standingSha) return "This version is already registered.";
  return undefined;
}

/** A fingerprint short enough for a row: its first 12 hex characters. */
export const shortFingerprint = (sha: string): string => `${sha.slice(0, "sha256:".length + 12)}…`;
