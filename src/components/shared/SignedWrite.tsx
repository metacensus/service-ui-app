import { type CanSign, useCanSign } from "@/hooks/useCanSign";
import queryClient from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { failureText } from "@/lib/failure";
import { PasskeyError, passkeyReasons } from "@/lib/passkey";
import { ApiError } from "@metacensus/library-api";
import { Button, type ButtonBadge, ConfirmDialog } from "@metacensus/library-ui";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, type ComponentProps, type MouseEvent } from "react";
import {
  answerExplanation,
  beginPress,
  signatureMade,
  inFlight,
  startFlight,
  useExplaining,
  useSigningPhase,
} from "@/lib/signingActivity";
import { HINT_SIGNATURES, signatureCount } from "@/lib/signingMemory";
import { sessionKeyQuery } from "../../hooks/keys";

/**
 * What a signing press's mutation reports to its button: `busy` while it runs, `signing` the record it signs, as "the vote";
 * `asks` the prompts it asks when that is more than one, which the same `SignPrompt` line beside the button takes.
 */
type SignsOptions = { busy?: boolean; signing?: string; asks?: Asks };

/** The one badge of a press that makes no signature of the member's own, as an upload does: MetaCensus seals the file it stores, and the seal draws as `org-seal`. */
export const sealedBadges: ButtonBadge[] = ["org-seal"];

/** What signsProps spreads, held to Button's props so a prop the library renames fails to compile. */
type SigningButtonProps = Partial<ComponentProps<typeof Button>>;

/** The app's own class for a signing button, tall enough to touch; see globals.css. */
const signingButton = "signing-button";

/**
 * One `user-signature` badge for each signature a press makes, which is a prompt it asks.
 * `asks` is what the line beside the button takes, so the badges and the line count alike;
 * a count of equal prompts, like a paper each, shows one badge and leaves its number to the line.
 * A button with no line gives the number of signatures.
 */
export const badgesOf = (asks?: Asks | number): ButtonBadge[] =>
  Array.from({ length: typeof asks === "number" ? asks : Array.isArray(asks) ? asks.length : 1 }, () => "user-signature");

/** What a press of equal prompts says it signs, since its single badge cannot: "Signs 5 times with your passkey". Prompts each named have the library's own wording. */
const countLabel = (asks?: Asks): string | undefined =>
  asks && !Array.isArray(asks) ? `Signs ${asks.count} times with your passkey` : undefined;

/** Why a signing button does nothing, for each `CanSign` but `"yes"`. */
export const cannotSignWords: Record<Exclude<CanSign, "yes">, string> = {
  no: passkeyReasons.unset,
  checking: "Checking this device's key…",
  unread: "We couldn't check this device's key. Reload the page to try again.",
};

/**
 * Spread on a Button that signs, which then shows `badgesOf(asks)`. Until `canSign` is `"yes"` it stays focusable,
 * and `badgesLabel` says why it does nothing.
 * Pass the press handler here, so a keyless press never runs it.
 * While `busy`, or while another signing press is in flight, the button keeps its colour and label and ignores the press.
 * A press that names a `signing` record is the one the signer explains first and counts after; a press with none signs no record.
 */
export function signsProps(canSign: CanSign, onClick?: () => void, { busy, signing, asks }: SignsOptions = {}) {
  const badges = badgesOf(asks);
  if (canSign !== "yes") {
    return {
      className: signingButton,
      badges,
      "aria-disabled": true as const,
      badgesLabel: cannotSignWords[canSign],
      onClick: (event: MouseEvent) => event.preventDefault(),
    } satisfies SigningButtonProps;
  }
  return {
    className: signingButton,
    badges,
    badgesLabel: countLabel(asks),
    "aria-busy": busy || undefined,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (busy || inFlight()) return event.preventDefault();
      beginPress(signing ?? false);
      onClick?.();
    },
  } satisfies SigningButtonProps;
}

/** Opens before the device asks on a member's first press that signs a record; mounted once in the authenticated layout. */
export function SigningExplanation() {
  const signing = useExplaining();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // A page the member has left no longer has a press to go on with.
  useEffect(() => answerExplanation(false), [pathname]);
  return (
    <ConfirmDialog
      open={signing !== undefined}
      title="Your signature"
      confirmLabel="Continue"
      onConfirm={() => answerExplanation(true)}
      onClose={() => answerExplanation(false)}
    >
      Your device will ask for your fingerprint, face or PIN. That signs {signing}, so anyone can check it came from you and was not changed.
    </ConfirmDialog>
  );
}

/** Words for how many prompts a press asks. */
const times = (count: number) => (count === 2 ? "twice" : `${count} times`);

/** The prompts a press asks: each named, or a count of equal ones, as `{ count: 5, each: "paper" }`. */
export type Asks = string[] | { count: number; each: string };

/** What the line beside a signing button says before the device asks. */
export function askingLine(asks: Asks | undefined, signatures: number): string | undefined {
  const count = Array.isArray(asks) ? asks.length : (asks?.count ?? 1);
  if (count > 1) {
    const each = Array.isArray(asks) ? asks.map((record) => `once for ${record}`).join(", ") : `once for each ${asks!.each}`;
    return signatures < HINT_SIGNATURES
      ? `Your device will ask for your fingerprint, face or PIN ${times(count)}: ${each}.`
      : `Asks for your passkey ${times(count)}.`;
  }
  return signatures < HINT_SIGNATURES ? "Your device will ask for your fingerprint, face or PIN." : undefined;
}

/** A passkey prompt the member dismissed or let time out, which the browser reports alike: their choice, not a failure. */
export const isChoice = (error: unknown): boolean => error instanceof PasskeyError && error.reason === "cancelled";

/** The classes of the row holding a signing button and its line: on a phone the line sits above the button, where the device's own sheet leaves it in view, and its gap leaves the button's badges room above it. */
export const signRow = "flex flex-col-reverse gap-5 sm:flex-col sm:gap-2";

/**
 * The line beside a signing button, one live region through its whole press.
 * `signing` names the record, as "the statement"; `asks` names each prompt of a
 * press that asks more than once; `choice` replaces the line after a cancel;
 * `preparing` is what the press does before the device asks, as "Preparing the file…".
 */
export function SignPrompt({
  signing,
  pending,
  error,
  asks,
  choice = "Not signed. Nothing was saved, and your text is kept.",
  preparing = "Getting ready…",
}: {
  signing: string;
  pending?: boolean;
  error?: unknown;
  asks?: Asks;
  choice?: string;
  preparing?: string;
}) {
  const phase = useSigningPhase();
  const canSign = useCanSign();
  const { data: key } = useQuery(sessionKeyQuery, queryClient);
  // The write is in flight for as long as the line says so: no other press goes ahead of it, and its end clears the phase.
  useEffect(() => (pending ? startFlight() : undefined), [pending]);
  const text = pending
    ? phase === "waiting"
      ? `Waiting for your passkey: confirm on ${key?.otherDevice ? "the device that holds it" : "this device"}.`
      : phase === "signed"
        ? `Signed. Saving ${signing}…`
        : preparing
    : isChoice(error)
      ? choice
      : canSign === "yes"
        ? askingLine(asks, signatureCount())
        : undefined;
  return (
    <p role="status" className="text-xs text-muted-foreground">
      {text}
    </p>
  );
}

/** What a session with no key of the account's is told. */
export const noKeyWords = `${passkeyReasons.unset} Sign in again with your passkey or your phone.`;

/** What a session signing with a key on another device is told. */
export const otherDeviceWords =
  "Another device, your phone or a security key, holds the key this session signs with, so each button marked with a key asks it.";

export function signedWriteError(error: unknown): string {
  if (error instanceof PasskeyError) return passkeyReasons[error.reason];
  if (error instanceof ApiError) {
    return failureText(error, {}, "We couldn't save this. Check your details and try again.");
  }
  return error instanceof Error
    ? error.message
    : "There was a problem with your request.";
}

/**
 * What a failed signed write says when the member did not choose it: either the
 * device never signed, or the signature was made and the save failed.
 * `what` is the record, as "the vote"; `kept` is what stays in the form, when
 * anything does; `detail` is the screen's own reason for a failed save.
 * `signed` is whether the write got its signature, which the signer reports:
 * a write that failed before it, like a publication that does not resolve, says no signature was made.
 */
export function saveFailure(
  error: unknown,
  what: string,
  { kept, detail, signed = signatureMade() }: { kept?: string; detail?: string; signed?: boolean } = {}
): string {
  const keptLine = kept ? ` ${capital(kept)} is kept.` : "";
  if (error instanceof PasskeyError) return `${capital(what)} was not saved: ${passkeyReasons[error.reason]}${keptLine}`;
  const reason = error instanceof ApiError ? failureText(error, {}, detail ?? "Check your details and try again.") : (detail ?? signedWriteError(error));
  return signed
    ? `Your signature was made, but ${what} was not saved.${keptLine} ${reason}`
    : `${capital(what)} was not saved.${keptLine} ${reason}`;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
