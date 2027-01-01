import { type CredentialList, decodeBase64, encodeBase64 } from "@metacensus/library-api";

import { routes } from "@/lib/routes";
import { isUserHandle } from "@/lib/userHandle";

/** A key request's id: 32 random bytes the signed-in browser mints, in unpadded base64url. */
const REQUEST_ID = /^[A-Za-z0-9_-]{43}$/;

const BASE64URL = /^[A-Za-z0-9_-]+$/;

/**
 * The most credential ids a link carries, so it stays a QR code a phone's camera reads off a laptop screen. An account
 * holding more has its oldest left out: an authenticator holding only one of those is not refused, and the key made
 * there replaces that passkey.
 */
export const LINK_CREDENTIALS = 10;

/** The most bytes of a credential id, as WebAuthn holds one to. */
const CREDENTIAL_ID_BYTES = 1_023;

export const mintRequestId = (): string => encodeBase64(crypto.getRandomValues(new Uint8Array(32)), true);

/**
 * What the link carries: the request's id, the account it adds a key to, and the account's WebAuthn handle and
 * credential ids, so the new device makes its passkey under that handle and an authenticator already holding one of
 * those passkeys refuses.
 */
export type AddKeyLink = { id: string; userId: string; userHandle: string; credentialIds: string[] };

/** The link for request `id` to `userId`'s account, whose passkeys `account` lists: its `LINK_CREDENTIALS` most recent. */
export const linkTo = (id: string, userId: string, account: CredentialList): AddKeyLink => ({
  id,
  userId,
  userHandle: account.userHandle,
  // ListCredentials lists oldest first.
  credentialIds: account.items.slice(-LINK_CREDENTIALS).map((item) => item.credentialId),
});

const toUtf8 = new TextEncoder();
const fromUtf8 = new TextDecoder("utf-8", { fatal: true });

/**
 * The link the signed-in browser shows, as text and in its QR code:
 * `<origin>/add-key#<id>.<userId>.<userHandle>.<credentialId>…`, every segment base64url, so `.` parts them. The
 * fragment never reaches a server.
 */
export const addKeyLink = (origin: string, { id, userId, userHandle, credentialIds }: AddKeyLink): string =>
  `${origin}${routes.app.addKey}#${[id, encodeBase64(toUtf8.encode(userId), true), userHandle, ...credentialIds].join(".")}`;

/**
 * The link's fragment read back, with or without its `#`: a 32-byte request id, an account, a handle of 1 to 64 bytes
 * as `isUserHandle` reads, and 1 to `LINK_CREDENTIALS` credential ids of at most 1,023 bytes. Anything else is none, a mangled or
 * shortened link among them, and one with no handle: a passkey under any other handle would sit apart from the
 * account's.
 */
export function readAddKeyLink(hash: string): AddKeyLink | undefined {
  const [id = "", user = "", userHandle = "", ...credentialIds] = hash.replace(/^#/, "").split(".");
  if (!REQUEST_ID.test(id) || credentialIds.length < 1 || credentialIds.length > LINK_CREDENTIALS) return undefined;
  if (![user, userHandle, ...credentialIds].every((segment) => BASE64URL.test(segment))) return undefined;
  try {
    if (!isUserHandle(userHandle)) return undefined;
    for (const credentialId of credentialIds)
      if (decodeBase64(credentialId, true).length > CREDENTIAL_ID_BYTES) return undefined;
    const userId = fromUtf8.decode(decodeBase64(user, true));
    return userId ? { id, userId, userHandle, credentialIds } : undefined;
  } catch {
    return undefined;
  }
}
