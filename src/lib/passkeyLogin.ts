import { ApiError, decodeBase64, encodeBase64 } from "@metacensus/library-api";
import { candidateKeys, encodePublicKey, keyId } from "@metacensus/library-api/signing";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "@/lib/apiClient";
import { held, passkeyCeremony, PasskeyError, storePasskey } from "@/lib/passkey";
import { assertionOf } from "@/lib/passkeySigner";

/**
 * The keyId of the key the signed-in account signed up with, as the server
 * holds it. Every account is created by a signed sign-up, so `/self` always
 * carries `userSignature`.
 */
export const accountKeyId = async (): Promise<string | undefined> =>
  (await apiClient.getSelfSigned({})).userSignature?.keyId;

/** A login challenge's bytes, and when, by this client's clock, the API stops accepting it. */
export interface HeldChallenge {
  bytes: Uint8Array<ArrayBuffer>;
  expires: number;
}

/** A challenge this close to its expiry is fetched again, so a press never sends one about to lapse. */
const MARGIN_MS = 30_000;
/** The contract's lifetime, the most a challenge is held. */
const LIFETIME_MS = 5 * 60_000;

const untilStale = (challenge: HeldChallenge): number => Math.max(0, challenge.expires - MARGIN_MS - Date.now());

/** Whether `challenge` can still be sent. */
export const fresh = (challenge: HeldChallenge | undefined): challenge is HeldChallenge =>
  challenge !== undefined && untilStale(challenge) > 0;

/**
 * The challenge the log-in page holds before the press, so the press can ask
 * for the passkey before anything awaits: WebKit lets a page start a passkey
 * prompt only within the press's brief activation. It is fetched again as it
 * nears its expiry, and on the page's return to focus once stale; a spent one
 * is invalidated by the page.
 */
export const loginChallengeQuery = queryOptions({
  queryKey: ["login-challenge"],
  queryFn: async (): Promise<HeldChallenge> => {
    const { challenge, expires } = await apiClient.createLoginChallenge({});
    // Its lifetime runs from its arrival, at most the contract's, so a skewed clock shortens it and never lengthens it.
    const arrival = Date.now();
    const lifetime = expires ? Math.min(Date.parse(expires) - arrival, LIFETIME_MS) : LIFETIME_MS;
    return { bytes: decodeBase64(challenge, true), expires: arrival + Math.max(0, lifetime) };
  },
  staleTime: ({ state }) => (state.data ? untilStale(state.data) : 0),
  // One stale on arrival, under a clock far ahead of the server's, waits for the press rather than looping.
  refetchInterval: ({ state }) => (state.data && untilStale(state.data)) || false,
  refetchOnWindowFocus: true,
});

/** Tells the password manager, where the browser has WebAuthn's Signal API, that no account holds this passkey; best-effort. */
function signalUnknown(rawId: ArrayBuffer): void {
  if (typeof PublicKeyCredential === "undefined" || !("signalUnknownCredential" in PublicKeyCredential)) return;
  try {
    PublicKeyCredential.signalUnknownCredential({
      rpId: location.hostname,
      credentialId: encodeBase64(new Uint8Array(rawId), true),
    }).catch(() => {});
  } catch {}
}

/**
 * Tells the password manager, where the browser has WebAuthn's Signal API,
 * every passkey the account holds, so it drops the ones filed under the
 * account's handle that the account no longer holds; best-effort. It reads
 * `ListCredentials` fresh, never through the query cache, and signals only a
 * read that succeeded with a handle and at least one credential: an empty one
 * is an account the store holds no credentials for, and signalling it would
 * drop valid passkeys.
 */
export async function signalAcceptedCredentials(): Promise<void> {
  if (typeof PublicKeyCredential === "undefined" || !("signalAllAcceptedCredentials" in PublicKeyCredential)) return;
  try {
    const { items, userHandle } = await apiClient.unsigned.listCredentials({});
    if (!userHandle || !items?.length) return;
    await PublicKeyCredential.signalAllAcceptedCredentials({
      rpId: location.hostname,
      userId: userHandle,
      allAcceptedCredentialIds: items.map((credential) => credential.credentialId),
    });
  } catch {}
}

/**
 * Logs in over `challenge` with whichever passkey the browser offers, this
 * device's or a phone's over its QR code, or only `linking`'s, the credential id
 * of a device link's new passkey. A refusal as `unknown_key` asks the browser to
 * forget the passkey or, when linking, says the passkey joined no account. It
 * stores the key that signed the login as the session's: of the keys the
 * assertion's signature recovers, the one `/self` says the account signed up
 * with, or one `ListKeys` lists, then signals the account's passkeys. The
 * prompt opens before anything awaits. A login that stores no key, by a key the
 * account does not hold or because a read after it failed, is logged out at
 * once.
 */
export async function logInWithPasskey(challenge: Uint8Array<ArrayBuffer>, { linking }: { linking?: ArrayBuffer } = {}): Promise<void> {
  const credential = await passkeyCeremony(() =>
    navigator.credentials.get({
      publicKey: {
        challenge,
        userVerification: "required",
        ...(linking && { allowCredentials: [{ type: "public-key", id: linking }] }),
      },
    })
  );
  const assertion = assertionOf(credential.response as AuthenticatorAssertionResponse);
  const candidates = await candidateKeys(assertion);
  try {
    await apiClient.login({ assertion });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401 && error.failure?.code === "unknown_key")) throw error;
    if (linking) throw new PasskeyError("unlinked", { cause: error });
    signalUnknown(credential.rawId);
    throw new PasskeyError("unknownKey", { cause: error });
  }

  try {
    const account = await accountKeyId();
    const encoded = await Promise.all(candidates.map(encodePublicKey));
    const ids = await Promise.all(candidates.map(keyId));
    let at = ids.indexOf(account as string);
    if (at < 0) {
      // `ListKeys` leaves out the sign-up key, so it is read only for a login by another.
      const listed = (await apiClient.listKeys({})).map((key) => key.publicKey);
      at = encoded.findIndex((publicKey) => listed.includes(publicKey));
    }
    if (at < 0) throw new PasskeyError("notAccount");
    await storePasskey({ credentialId: credential.rawId, publicKey: encoded[at]!, ...held(credential) });
  } catch (error) {
    // A logout the server refuses still ends the session here: apiClient sends no token after it.
    await apiClient.logout().catch(() => {});
    throw error;
  }
  void signalAcceptedCredentials();
}
