import {
  ApiError,
  type CredentialList,
  decodeBase64,
  encodeBase64,
  type Key,
  type KeyRequest,
  type KeyRequest_Possession as Possession,
  type Signature,
} from "@metacensus/library-api";
import { decodePublicKey, keyId } from "@metacensus/library-api/signing";

import { canSignQuery } from "@/hooks/keys";
import { apiClient } from "@/lib/apiClient";
import { credentialsQuery, keysQuery } from "@/lib/keys";
import { type Passkey, registerPasskey, storePasskey } from "@/lib/passkey";
import { signalAcceptedCredentials } from "@/lib/passkeyLogin";
import { signWith } from "@/lib/passkeySigner";
import queryClient from "@/lib/queryClient";
import type { AddKeyLink } from "../model/link";
import type { Account, KeptKey } from "../model/join";

/** How often each side reads the request while it waits on the other. */
export const POLL_MS = 2_000;

const KEY_TYPE = "metacensus.v1.Key";

// --- The device being added ---------------------------------------------------

const passkeyOf = (key: KeptKey): Passkey => ({ credentialId: decodeBase64(key.credentialId, true).buffer, publicKey: key.publicKey });

/**
 * The first prompt: a passkey from whatever the browser offers but the passkeys the link names, named for the account
 * and under the account's handle, in the form the tab keeps.
 */
export async function makeKey(account: Account, link: AddKeyLink): Promise<KeptKey> {
  const { credentialId, publicKey } = await registerPasskey({ name: account.name, email: account.email }, undefined, {
    userHandle: link.userHandle,
    items: link.credentialIds.map((credentialId) => ({ credentialId })),
  });
  return { credentialId: encodeBase64(new Uint8Array(credentialId), true), publicKey };
}

/** The second prompt: the key signs its possession over the key record the account would hold. */
export async function signPossession(link: AddKeyLink, key: KeptKey): Promise<Possession> {
  const content: Key = { publicKey: key.publicKey, credentialId: key.credentialId, userId: link.userId };
  const { signature } = await signWith(passkeyOf(key))(content, KEY_TYPE);
  return { assertion: signature.assertion, time: signature.time };
}

/** A session secret: 32 random bytes, base64url, that this device alone holds. */
export const mintSecret = (): string => encodeBase64(crypto.getRandomValues(new Uint8Array(32)), true);

/**
 * The post: the request goes up under the link's id with its possession and the SHA-256 of `secret`. The answer names
 * when the request expires.
 */
export async function postRequest(link: AddKeyLink, key: KeptKey, possession: Possession, secret: string): Promise<string> {
  const verifier = new Uint8Array(await crypto.subtle.digest("SHA-256", decodeBase64(secret, true)));
  const posted = await apiClient.unsigned.createKeyRequest({
    keyRequestId: link.id,
    publicKey: key.publicKey,
    credentialId: key.credentialId,
    userId: link.userId,
    possession,
    sessionVerifier: encodeBase64(verifier, true),
  });
  return posted.expires ?? "";
}

/** Whether a read failed because the request is absent: not yet posted or approved, as above, or expired. */
export const isAbsent = (error: unknown): boolean => error instanceof ApiError && error.status === 404;

/** Once Approved: the session secret buys a session with no prompt, the key becomes this device's, and it signals the account's passkeys. */
export async function takeSession(id: string, key: KeptKey, secret: string): Promise<void> {
  await apiClient.createKeyRequestSession({ keyRequestId: id, sessionSecret: secret });
  await storePasskey(passkeyOf(key));
  queryClient.clear();
  queryClient.setQueryData(canSignQuery.queryKey, true);
  void signalAcceptedCredentials();
}

// --- The signed-in browser ------------------------------------------------------

// The live keys read first, so a key the list already holds never reads as removed while they catch up.
const keysChanged = async () => {
  await queryClient.refetchQueries({ queryKey: credentialsQuery.queryKey, exact: true });
  await queryClient.invalidateQueries({ queryKey: keysQuery.queryKey, refetchType: "all" });
  await queryClient.invalidateQueries({ queryKey: canSignQuery.queryKey });
};

/** Approves the request: this session's key signs `CreateKey` for its key, carrying the possession the new device posted. */
export async function approveRequest(request: KeyRequest): Promise<void> {
  const { publicKey, credentialId, userId, possession } = request;
  if (!possession?.assertion || !possession.time) throw new Error("The device has not proved it holds its key.");
  await apiClient.createKey({
    content: { publicKey, credentialId, userId },
    possession: { keyId: await keyId(await decodePublicKey(publicKey)), time: possession.time, assertion: possession.assertion },
  });
  await keysChanged();
}

/** The `here` way's work between its presses: the passkey it made, and the key record and possession it signed. */
export type Enrolment = { passkey?: Passkey; content?: Key; possession?: Signature };

/**
 * The `here` way's first press: a passkey on whatever the browser offers but this account's own passkeys, under the
 * account's handle, then its possession of itself. A step already done in `held` is not asked again. `made` reports the
 * new key by its credential id, `prompted` the signature.
 */
export async function makeHere(
  held: Enrolment,
  self: { id: string; name: string; email: string },
  account: CredentialList,
  { made, prompted }: { made: (keyRef: string) => void; prompted: () => void }
): Promise<void> {
  if (!held.passkey) {
    held.passkey = await registerPasskey({ name: self.name, email: self.email }, "cross-platform", account);
    made(encodeBase64(new Uint8Array(held.passkey.credentialId), true));
  }
  if (!held.possession) {
    const { publicKey, credentialId } = held.passkey;
    held.content = { publicKey, credentialId: encodeBase64(new Uint8Array(credentialId), true), userId: self.id };
    held.possession = (await signWith(held.passkey)(held.content, KEY_TYPE)).signature;
    prompted();
  }
}

/**
 * The `here` way's second press: this session's key signs `CreateKey` over what the first press signed. A CreateKey
 * whose answer was lost, or refused for a key already enrolled, passes when `ListKeys` then lists a key. Once it
 * passes, it signals the account's passkeys.
 */
export async function addHere(held: Enrolment): Promise<void> {
  const { content, possession } = held;
  if (!content || !possession) throw new Error("The new key has not signed for itself.");
  try {
    await apiClient.createKey({ content, possession });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    await keysChanged();
    if (!(await queryClient.ensureQueryData(keysQuery)).length) throw error;
    void signalAcceptedCredentials();
    return;
  }
  await keysChanged();
  void signalAcceptedCredentials();
}
