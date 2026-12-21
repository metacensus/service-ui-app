import { zodResolver } from "@hookform/resolvers/zod";
import { ApiError } from "@metacensus/library-api";
import { Button, Field, Input, Label, Notice, StatusLine } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { isChoice, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { taggedName } from "@/lib/accountTag";
import { apiClient, rateLimitMessage } from "@/lib/apiClient";
import { formatDateTime } from "@/lib/date";
import { PasskeyError, passkeyReasons } from "@/lib/passkey";
import queryClient from "@/lib/queryClient";
import { deviceLinkQuery, lookupQuery } from "../data/deviceLink";
import { approveDevice } from "../data/flow";
import { CODE_LENGTH, codeFromHash, formatCode, normaliseCode } from "../model/code";
import { type ApproveStep, approveStep } from "../model/step";

const CodeSchema = z.object({
  code: z.string().refine((text) => normaliseCode(text).length === CODE_LENGTH, { error: "The code is 8 letters" }),
});

/** What a failed step says: a passkey's own reason, the rate limit, a code no link holds, or that the account could not take the key. */
export function approveError(error: unknown): string {
  if (error instanceof PasskeyError) return passkeyReasons[error.reason];
  const limited = rateLimitMessage(error, "look up a device");
  if (limited) return limited;
  if (error instanceof ApiError && error.status === 404) return "No device is waiting under that code. It may have expired.";
  if (error instanceof ApiError && error.status === 409) return "Another account already claimed that code.";
  return "We couldn't add that device. Try again.";
}

/** The sentence the page's one status line says for each step. */
const said = (step: ApproveStep, label?: string): string | undefined =>
  ({
    lookup: undefined,
    claim: undefined,
    wait: "Waiting for the device to prove it holds its key. Keep both devices open.",
    approve: `${label} holds its key. Add it to your account when you are ready.`,
    expired: "The code expired before the device was added.",
  })[step];

/** "Approve a device": a device holding a key claims a new device's link, then signs its key into the account. `embedded` leaves the page's shell and heading to the host. */
export default function ApproveDevice({ embedded = false }: { embedded?: boolean }) {
  const hash = useRouterState({ select: (state) => state.location.hash });
  const canSign = useCanSign();
  const { data: self } = useSelf();
  const [code, setCode] = useState(codeFromHash(hash));
  const [claimed, setClaimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState<string>();
  /** A passkey prompt the member dismissed, which is their choice and not a failure. */
  const [choice, setChoice] = useState<unknown>();
  const [codeRefused, setCodeRefused] = useState(false);
  const form = useForm<z.infer<typeof CodeSchema>>({
    resolver: zodResolver(CodeSchema),
    defaultValues: { code: formatCode(code) },
  });

  const lookup = useQuery({ ...lookupQuery(code), enabled: code.length === CODE_LENGTH && !done }, queryClient);
  const found = lookup.data;
  const mine = claimed || (!!self && found?.claim?.userId === self.id);
  const poll = useQuery({ ...deviceLinkQuery(found?.id ?? ""), enabled: !!found && mine && !done }, queryClient);
  const link = poll.data ?? found;
  const step = approveStep(link, poll.error, mine);
  // A session with no key of the account cannot claim, since it could not sign the approval.
  const keyless = !canSign;

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setFailed(undefined);
    setChoice(undefined);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      if (isChoice(error)) setChoice(error);
      else setFailed(approveError(error));
    } finally {
      setBusy(false);
    }
  };

  const claim = () =>
    run(async () => {
      if (!found) return;
      try {
        await apiClient.unsigned.createDeviceLinkClaim({ deviceLinkId: found.id });
      } catch (error) {
        // A link that is gone or already claimed is not this code's to try again.
        if (error instanceof ApiError && (error.status === 404 || error.status === 409)) setCodeRefused(true);
        throw error;
      }
      setClaimed(true);
    });

  const approve = () =>
    run(async () => {
      if (!link) return;
      await approveDevice(link);
      setDone(true);
    });

  /** Forgets the code, so another can be looked up. */
  const lookUpAnother = () => {
    queryClient.removeQueries({ queryKey: lookupQuery(code).queryKey });
    queryClient.removeQueries({ queryKey: deviceLinkQuery(found?.id ?? "").queryKey });
    setCode("");
    setClaimed(false);
    setCodeRefused(false);
    setFailed(undefined);
    form.reset({ code: "" });
  };

  const onLookup = ({ code: typed }: z.infer<typeof CodeSchema>) => {
    setFailed(undefined);
    const next = normaliseCode(typed);
    if (next === code) void lookup.refetch();
    else setCode(next);
  };

  const unread = lookup.error ? approveError(lookup.error) : undefined;
  const state = failed || unread || step === "expired" ? "failed" : done ? "done" : busy || step === "wait" ? "busy" : "idle";

  const Shell = embedded ? "div" : "main";
  return (
    <Shell className={embedded ? undefined : "mx-auto w-full max-w-lg"}>
      {!embedded && <h1 className="text-4xl font-medium sm:text-5xl">Approve a device.</h1>}
      {!done && step === "lookup" && (
        <form className="mt-8 flex flex-col gap-5" onSubmit={form.handleSubmit(onLookup)}>
          <p>
            Enter the code shown on the device under &ldquo;Add this device&rdquo;{embedded ? "." : ", or scan its QR code."}
          </p>
          <Field error={form.formState.errors.code && <span role="alert">{form.formState.errors.code.message}</span>}>
            <Label>Code</Label>
            <Input autoComplete="off" autoCapitalize="characters" spellCheck={false} {...form.register("code")} />
          </Field>
          <Button type="submit" aria-busy={lookup.isFetching}>
            {lookup.isFetching ? "Looking up…" : "Look up"}
          </Button>
        </form>
      )}
      {!done && link && step !== "expired" && (
        <section className="mt-8">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt>Device</dt>
            <dd>{link.deviceLabel}</dd>
            <dt>Asked</dt>
            <dd>{link.recorded ? formatDateTime(link.recorded) : ""}</dd>
            <dt>Code</dt>
            <dd className="font-mono">{formatCode(link.code)}</dd>
            <dt>Your account</dt>
            <dd>{self ? taggedName(self.name, self.id) : ""}</dd>
          </dl>
          <Notice className="mt-6">
            Only approve a device you are holding. MetaCensus never asks you to approve a device for anyone.
          </Notice>
          {step === "claim" && (
            <Button className="mt-6" onClick={claim} disabled={busy || keyless} aria-busy={busy}>
              {busy ? "Claiming…" : "This is my device"}
            </Button>
          )}
          {step === "claim" && keyless && <p className="mt-2 text-sm">{passkeyReasons.unset}</p>}
          {step === "approve" && (
            <div className={`mt-6 ${signRow}`}>
              <div>
                <Button {...signsProps(canSign, () => void approve(), { busy })}>
                  Add this device to my account
                </Button>
              </div>
              <SignPrompt
                signing="the device's key"
                pending={busy}
                error={choice}
                choice="Not signed. The device was not added, and its code is kept."
              />
            </div>
          )}
        </section>
      )}
      <StatusLine
        className="mt-6"
        state={state}
        fix={step === "expired" || codeRefused ? <Button onClick={lookUpAnother}>Look up another code</Button> : undefined}
      >
        {done ? `Added. ${link?.deviceLabel} can now sign in to your account.` : (failed ?? unread ?? said(step, link?.deviceLabel))}
      </StatusLine>
    </Shell>
  );
}
