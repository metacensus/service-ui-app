import { ApiError, encodeBase64 } from "@metacensus/library-api";
import { Button, StatusLine } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { badgesOf } from "@/components/shared/SignedWrite";
import { ApproveDevice, QrCode } from "@/features/device-link";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient } from "@/lib/apiClient";
import { getPasskey, type Passkey, PasskeyError, passkeyReasons, registerPasskey } from "@/lib/passkey";
import { signWith } from "@/lib/passkeySigner";
import queryClient from "@/lib/queryClient";
import { RETURN_PARAM, returnPath } from "@/lib/returnPath";
import { routes } from "@/lib/routes";
import { keysQuery } from "@/lib/secondKey";

/** The prompt in flight, and so the device it asks. */
export type Stage = "create" | "possession" | "confirm";

/** `held` is whether the key this session signs with is on another device, which the last prompt then asks. */
const device = (stage: Stage, held: boolean): string =>
  stage === "confirm" ? (held ? "the device holding your account's key" : "this device") : "your phone or security key";

const asking = (stage: Stage, held: boolean): string =>
  ({
    create: "Create the passkey on your phone or security key: choose it in your browser's prompt.",
    possession: "Approve on your phone or security key: it proves it holds the new passkey.",
    confirm: held
      ? "Approve on the device that holds your account's key, not the one that holds the new key: that key adds the new one to your account."
      : "Approve on this device: its passkey adds the new key to your account.",
  })[stage];

/**
 * Creates a passkey on another device, has it sign possession of itself, and
 * has this session's key sign CreateKey over the same content. The new passkey
 * is held in `pending` for a retry and never stored. A CreateKey whose answer
 * was lost, or refused for a key already enrolled, passes when `ListKeys` then
 * lists a key.
 */
export async function enrolSecondKey(
  pending: { current?: Passkey },
  self: { id: string; name: string; email: string },
  at: (stage: Stage) => void
): Promise<void> {
  at("create");
  pending.current ??= await registerPasskey({ name: self.name, email: self.email }, "cross-platform");
  const { publicKey, credentialId } = pending.current;
  const content = { publicKey, credentialId: encodeBase64(new Uint8Array(credentialId), true), userId: self.id };
  at("possession");
  const { signature: possession } = await signWith(pending.current)(content, "metacensus.v1.Key");
  at("confirm");
  try {
    await apiClient.createKey({ content, possession });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    await queryClient.invalidateQueries({ queryKey: keysQuery.queryKey, refetchType: "all" });
    if (!(await queryClient.ensureQueryData(keysQuery)).length) throw error;
    return;
  }
  await queryClient.invalidateQueries({ queryKey: keysQuery.queryKey, refetchType: "all" });
}

/** The signatures `enrolSecondKey` asks for, on every try: the new key's possession, then `CreateKey` from this session's key. Creating the passkey signs nothing. */
export const ENROL_SIGNATURES = 2;

/** What a failed prompt or write says, naming the device it was asking. */
export function secondKeyNotice(error: unknown, stage: Stage, held = false): string {
  if (error instanceof PasskeyError) return `${passkeyReasons[error.reason]} Asked: ${device(stage, held)}.`;
  if (error instanceof ApiError) return "Your account couldn't add that key. Try again.";
  return "We couldn't add that key. Try again.";
}

export default function SecondKey() {
  const router = useRouter();
  const returnTo = returnPath(useSearch({ strict: false })[RETURN_PARAM]);
  const { data: self } = useSelf();
  const keys = useQuery(keysQuery, queryClient);
  const { data: stored } = useQuery({ queryKey: ["second-key", "stored"], queryFn: getPasskey }, queryClient);
  const held = stored?.otherDevice === true;
  const pending = useRef<Passkey>(undefined);
  const [stage, setStage] = useState<Stage>();
  const [failed, setFailed] = useState<string>();
  const [phone, setPhone] = useState(false);

  // A list that comes back holding a key, from a retry, sends the account on.
  useEffect(() => {
    if (keys.data?.length) router.history.push(returnTo);
  }, [keys.data, router]);

  const add = async () => {
    if (!self || stage) return;
    setFailed(undefined);
    let at: Stage = "create";
    try {
      await enrolSecondKey(pending, self, (next) => setStage((at = next)));
    } catch (error) {
      setFailed(secondKeyNotice(error, at, held));
      return;
    } finally {
      setStage(undefined);
    }
    router.history.push(returnTo);
  };

  const unread = keys.isError;
  const address = `${typeof window === "undefined" ? "" : window.location.origin}${routes.app.device}`;
  return (
    <main className="mx-auto w-full max-w-lg">
      <h1 className="text-4xl font-medium sm:text-5xl">Add a second key.</h1>
      <p className="mt-8">
        {held
          ? "Your account's key is on another device. If that device is lost, so is the account."
          : "Your account holds one key, on this device. If this device is lost, so is the account."}{" "}
        Add a second key on {held ? "a different device" : "another device"}, in one of two ways.
      </p>
      <p className="mt-4">
        <strong>Use your phone</strong>: open a link on it and enter the code it shows.
      </p>
      <p className="mt-4">
        <strong>Add a key on another device</strong>: your browser will offer a phone, by a code to scan, or a security
        key. Three prompts follow. Two ask your phone or security key, to create the passkey and to approve it. The last
        asks {held ? "the device holding your account's key" : "this device"}.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {unread ? (
          <Button onClick={() => void keys.refetch()}>Check again</Button>
        ) : (
          <Button onClick={add} disabled={!self || !!stage} aria-busy={!!stage} badges={badgesOf(ENROL_SIGNATURES)}>
            {stage ? "Adding…" : failed ? "Try again" : "Add a key on another device"}
          </Button>
        )}
        <Button onClick={() => setPhone((open) => !open)} aria-expanded={phone} aria-controls="use-your-phone">
          Use your phone
        </Button>
      </div>
      <StatusLine state={stage ? "busy" : failed || unread ? "failed" : "idle"}>
        {stage
          ? asking(stage, held)
          : (failed ?? (unread ? "We couldn't check which keys your account holds." : undefined))}
      </StatusLine>
      {phone && (
        <section id="use-your-phone" className="mt-8" aria-label="Use your phone">
          <p>
            On your phone, open <strong>{address}</strong> or scan this code, then create a passkey there. The phone shows a
            code: enter it below.
          </p>
          <div className="mt-4 h-48 w-48">
            <QrCode value={address} label="QR code to add this phone" />
          </div>
          <div className="mt-6">
            <ApproveDevice embedded />
          </div>
        </section>
      )}
    </main>
  );
}
