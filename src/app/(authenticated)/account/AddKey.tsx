import { ApiError, type CredentialList, encodeBase64 } from "@metacensus/library-api";
import { Button, StatusLine } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { badgesOf } from "@/components/shared/SignedWrite";
import { ApproveDevice, QrCode } from "@/features/device-link";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient } from "@/lib/apiClient";
import { failureText } from "@/lib/failure";
import { type Passkey, PasskeyError, passkeyReasons, registerPasskey } from "@/lib/passkey";
import { signalAcceptedCredentials } from "@/lib/passkeyLogin";
import { signWith } from "@/lib/passkeySigner";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { keysQuery } from "@/lib/keys";
import { sessionKeyQuery } from "@/hooks/keys";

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
 * Creates a passkey on another device, under `account`'s handle and on none
 * that holds one of `account`'s passkeys, has it sign possession of itself,
 * and has this session's key sign CreateKey over the same content. The new
 * passkey is held in `pending` for a retry and never stored. A CreateKey whose
 * answer was lost, or refused for a key already enrolled, passes when
 * `ListKeys` then lists a key. Once it passes, it signals the account's
 * passkeys.
 */
export async function enrolKey(
  pending: { current?: Passkey },
  self: { id: string; name: string; email: string },
  account: CredentialList,
  at: (stage: Stage) => void
): Promise<void> {
  at("create");
  pending.current ??= await registerPasskey({ name: self.name, email: self.email }, "cross-platform", account);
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
    void signalAcceptedCredentials();
    return;
  }
  await queryClient.invalidateQueries({ queryKey: keysQuery.queryKey, refetchType: "all" });
  void signalAcceptedCredentials();
}

/** What `enrolKey` signs. */
export const ENROL_SIGNATURES = 2;

/** What a failed prompt or write says, naming the device it was asking. */
export function enrolNotice(error: unknown, stage: Stage, held = false): string {
  if (error instanceof PasskeyError) return `${passkeyReasons[error.reason]} Asked: ${device(stage, held)}.`;
  if (error instanceof ApiError) return failureText(error, {}, "Your account couldn't add that key. Try again.");
  return "We couldn't add that key. Try again.";
}

/**
 * The Keys section's way to add a key, in the two ways, under `account`, the
 * account's handle and passkeys, read before the press so the prompt opens
 * before anything awaits. `unread` is a key list or handle that could not be
 * read, which `onRetry` reads again.
 */
export function AddKey({ account, unread, onRetry }: { account?: CredentialList; unread: boolean; onRetry: () => void }) {
  const { data: self } = useSelf();
  const { data: stored } = useQuery(sessionKeyQuery, queryClient);
  const held = stored?.otherDevice === true;
  const pending = useRef<Passkey>(undefined);
  const [stage, setStage] = useState<Stage>();
  const [failed, setFailed] = useState<string>();
  const [phone, setPhone] = useState(false);

  const add = async () => {
    if (!self || !account || stage) return;
    setFailed(undefined);
    let at: Stage = "create";
    try {
      await enrolKey(pending, self, account, (next) => setStage((at = next)));
    } catch (error) {
      setFailed(enrolNotice(error, at, held));
      return;
    } finally {
      setStage(undefined);
    }
  };

  const address = `${typeof window === "undefined" ? "" : window.location.origin}${routes.app.device}`;
  return (
    <div className="mt-6">
      <p>
        Add a key on {held ? "a different device" : "another device"}, in one of two ways.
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
          <Button onClick={onRetry}>Check again</Button>
        ) : (
          <Button onClick={add} disabled={!self || !account || !!stage} aria-busy={!!stage} badges={badgesOf(ENROL_SIGNATURES)}>
            {stage ? "Adding…" : failed ? "Try again" : "Add a key on another device"}
          </Button>
        )}
        <Button onClick={() => setPhone((open) => !open)} aria-expanded={phone} aria-controls="use-your-phone">
          Use your phone
        </Button>
      </div>
      <StatusLine state={stage ? "busy" : failed ? "failed" : "idle"}>
        {stage ? asking(stage, held) : failed}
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
    </div>
  );
}
