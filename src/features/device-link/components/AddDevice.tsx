import type { DeviceLink } from "@metacensus/library-api";
import { Button, StatusLine } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { badgesOf } from "@/components/shared/SignedWrite";
import { taggedName } from "@/lib/accountTag";
import { rateLimitMessage } from "@/lib/apiClient";
import { type Passkey, PasskeyError, passkeyReasons } from "@/lib/passkey";
import { fresh, loginChallengeQuery } from "@/lib/passkeyLogin";
import queryClient from "@/lib/queryClient";
import { deviceLinkQuery } from "../data/deviceLink";
import { JOIN_SIGNATURES, openDeviceLink, proveDevice, signInWithNewKey } from "../data/flow";
import { approveLink, deviceLabel, formatCode } from "../model/code";
import { type JoinStep, joinStep } from "../model/step";
import { QrCode } from "./QrCode";
import { useNavigate } from "@tanstack/react-router";

/** What a failed step says: a passkey's own reason, the rate limit, or that the account could not take the device. */
export function addDeviceError(error: unknown): string {
  if (error instanceof PasskeyError) return passkeyReasons[error.reason];
  return rateLimitMessage(error, "add a device") ?? "We couldn't add this device. Try again.";
}

/** The sentence the page's one status line says for each step. */
const said = (step: JoinStep, name?: string): string | undefined =>
  ({
    start: undefined,
    show: "Waiting for a device to enter this code.",
    ask: `${name} claimed this device. Confirm to continue.`,
    wait: `Waiting for ${name} to approve this device. Keep this page open.`,
    signIn: "Approved. Signing in with the new key.",
    expired: "The code expired before it was approved.",
  })[step];

/** The step that asks whether to join: its one button signs the new key's possession. */
export function JoinAsk({
  name,
  userId,
  deviceLabel,
  busy,
  onJoin,
}: {
  name: string;
  userId: string;
  deviceLabel?: string;
  busy: boolean;
  onJoin: () => void;
}) {
  const who = taggedName(name, userId);
  return (
    <>
      <h2 className="text-2xl font-medium">Join {who}&apos;s account?</h2>
      <p className="mt-4">
        {who} is approving {deviceLabel}. Only say yes if that is you.
      </p>
      <Button wrapperClassName="mt-6" onClick={onJoin} disabled={busy} aria-busy={busy} badges={badgesOf(JOIN_SIGNATURES)}>
        {busy ? "Proving…" : "Yes, join"}
      </Button>
    </>
  );
}

/** "Add this device": a device with no key of the account asks a device with one to approve it. The page's shell is the route's. */
export default function AddDevice() {
  const navigate = useNavigate();
  const pending = useRef<Passkey>(undefined);
  const [created, setCreated] = useState<DeviceLink>();
  const [proved, setProved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [refused, setRefused] = useState(false);
  const signing = useRef(false);

  const read = useQuery({ ...deviceLinkQuery(created?.id ?? ""), enabled: !!created }, queryClient);
  // Held from the link on, so signing in over it opens the prompt within the press.
  const { data: challenge } = useQuery({ ...loginChallengeQuery, enabled: !!created }, queryClient);
  const link = read.data ?? created;
  const step = joinStep(link, read.error, proved);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setFailed(undefined);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setFailed(addDeviceError(error));
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    run(async () => {
      setCreated(await openDeviceLink(pending, deviceLabel(navigator.userAgent)));
      setProved(false);
    });

  const join = () =>
    run(async () => {
      if (!pending.current || !link) return;
      await proveDevice(pending.current, link);
      setProved(true);
    });

  /** `automatic` is the sign-in no press started: a prompt the browser refuses is then a wait for the press, not a failure. */
  const signIn = (automatic = false) =>
    run(async () => {
      setRefused(false);
      if (!pending.current) return;
      const held = fresh(challenge) ? challenge : await queryClient.fetchQuery({ ...loginChallengeQuery, staleTime: 0 });
      try {
        await signInWithNewKey(held.bytes, pending.current);
      } catch (error) {
        // A challenge a login carried is spent, whatever its answer.
        void queryClient.resetQueries({ queryKey: loginChallengeQuery.queryKey });
        if (automatic && error instanceof PasskeyError && error.reason === "cancelled") return setRefused(true);
        throw error;
      }
      void navigate({ to: "/dashboard" });
    });

  // Once approved, the new key signs in without a press; a prompt the browser refuses leaves the buttons.
  useEffect(() => {
    if (step !== "signIn" || signing.current) return;
    signing.current = true;
    void signIn(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const startAgain = () => {
    // A key that joined an account is not offered again.
    if (proved) pending.current = undefined;
    signing.current = false;
    setCreated(undefined);
    setFailed(undefined);
    setRefused(false);
  };

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const claim = link?.claim;
  const ready = fresh(challenge);
  // The press signs in over the held challenge, so it waits for one.
  const actions =
    step === "expired" || (step === "signIn" && (failed || refused)) ? (
      <div className="mt-4 flex gap-3">
        <Button onClick={() => void signIn()} disabled={busy || !ready}>
          Sign in
        </Button>
        <Button onClick={startAgain} disabled={busy}>
          Start again
        </Button>
      </div>
    ) : undefined;

  return (
    <>
      {step === "start" && (
        <>
          <p>
            Add this device to your account from a device that already holds a key. Your browser will create a passkey:
            this device, a phone or a security key can hold it.
          </p>
          <Button className="mt-6" onClick={start} disabled={busy} aria-busy={busy}>
            {busy ? "Creating a passkey…" : "Create a passkey for this device"}
          </Button>
        </>
      )}
      {step === "show" && link && (
        <>
          <p>
            On a device signed in to your account, open <strong>Approve a device</strong> and enter this code, or scan
            this code with its camera. The code works for 10 minutes.
          </p>
          <dl className="mt-6">
            <dt className="text-sm">Your code</dt>
            <dd className="font-mono text-4xl tracking-widest">{formatCode(link.code)}</dd>
          </dl>
          <div className="mt-6 h-48 w-48">
            <QrCode value={approveLink(origin, link.code)} label="QR code to approve this device" />
          </div>
        </>
      )}
      {step === "ask" && claim && (
        <JoinAsk name={claim.userName} userId={claim.userId} deviceLabel={link.deviceLabel} busy={busy} onJoin={join} />
      )}
      <StatusLine
        className="mt-6"
        state={failed || step === "expired" ? "failed" : refused ? "idle" : busy || step === "wait" || step === "signIn" ? "busy" : "idle"}
      >
        {failed ?? (refused ? "Approved. Sign in to finish." : said(step, claim && taggedName(claim.userName, claim.userId)))}
      </StatusLine>
      {actions}
    </>
  );
}
