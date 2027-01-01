import { type CredentialList, decodeBase64, encodeBase64 } from "@metacensus/library-api";
import { decodePublicKey, encodePublicKey, keyId } from "@metacensus/library-api/signing";
import { get, set } from "@/lib/indexdb";

const STORE_KEY = "passkey";

/** The key a session signs with. `otherDevice` marks one another device holds: a phone over its QR code, or a security key. */
export interface Passkey {
  credentialId: ArrayBuffer;
  publicKey: string;
  otherDevice?: true;
}

/** A passkey as registered: `userHandle` is the `user.id` it was created with, base64url. */
export interface RegisteredPasskey extends Passkey {
  userHandle: string;
}

/** `otherDevice` for a credential another device holds, which WebAuthn reports as cross-platform. */
export const held = (credential: PublicKeyCredential): Pick<Passkey, "otherDevice"> =>
  credential.authenticatorAttachment === "cross-platform" ? { otherDevice: true } : {};

/** What each way a passkey can fail tells the person, at sign-up, at log-in and at a signed write alike. */
export const passkeyReasons = {
  cancelled: "The passkey prompt didn't finish. Try again.",
  failed: "Your device couldn't create or use a passkey.",
  unsupported:
    "This browser can't use a passkey. Update it, or use another browser.",
  unset: "This device holds no key to sign with.",
  notAccount: "That passkey isn't one your account holds.",
  unknownKey: "No account here holds that passkey. Choose another, or get started if you're new to MetaCensus.",
  alreadyHeld: "That device already holds a key for your account. Use another one.",
} as const;

export class PasskeyError extends Error {
  constructor(
    readonly reason: keyof typeof passkeyReasons,
    options?: ErrorOptions
  ) {
    super(passkeyReasons[reason], options);
    this.name = "PasskeyError";
  }
}

function passkeysSupported(): boolean {
  return typeof navigator !== "undefined" && navigator.credentials !== undefined;
}

/**
 * `call` runs before the first await, so it keeps the page's user gesture.
 * WebAuthn's NotAllowedError covers a cancel, a timeout and a lost gesture alike.
 */
export async function passkeyCeremony(
  call: () => Promise<Credential | null>
): Promise<PublicKeyCredential> {
  if (!passkeysSupported()) throw new PasskeyError("unsupported");
  let credential: Credential | null;
  try {
    credential = await call();
  } catch (cause) {
    const cancelled =
      cause instanceof DOMException && cause.name === "NotAllowedError";
    throw new PasskeyError(cancelled ? "cancelled" : "failed", { cause });
  }
  if (!credential) throw new PasskeyError("failed");
  return credential as PublicKeyCredential;
}

/** The account a passkey is created under: its handle, and the passkeys an authenticator holding one of refuses, which need no key ids. */
export type PasskeyAccount = Pick<CredentialList, "userHandle"> & {
  items: Pick<CredentialList["items"][number], "credentialId">[];
};

const randomBytes = () => crypto.getRandomValues(new Uint8Array(32));

/**
 * A new passkey, on this device, a phone or a security key, held unstored:
 * storing it replaces the session's key, so that waits for an account to
 * accept it. It is created under `account`'s handle, or a random one for a
 * passkey no account holds yet. An authenticator holding one of `account`'s
 * passkeys refuses, as `alreadyHeld`: a passkey under the same handle would
 * replace it. `account` needs no key ids, which an add-key link leaves out.
 */
export async function registerPasskey(
  user: { name: string; email: string },
  authenticatorAttachment?: AuthenticatorAttachment,
  account?: PasskeyAccount
): Promise<RegisteredPasskey> {
  const userHandle = account ? decodeBase64(account.userHandle, true) : randomBytes();
  const excludeCredentials = (account?.items ?? []).map(
    ({ credentialId }): PublicKeyCredentialDescriptor => ({ type: "public-key", id: decodeBase64(credentialId, true) })
  );
  const credential = await passkeyCeremony(() =>
    navigator.credentials.create({
      publicKey: {
        rp: { name: "MetaCensus" },
        // Nothing verifies this response: signUp proves possession with an
        // assertion, so the challenge is random and unstored. Sign-up sends
        // the handle as `userHandle`.
        user: {
          id: userHandle,
          name: user.email,
          displayName: user.name,
        },
        challenge: randomBytes(),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "required",
          ...(authenticatorAttachment && { authenticatorAttachment }),
        },
        ...(excludeCredentials.length && { excludeCredentials }),
      },
    })
  ).catch((error: unknown) => {
    const held = error instanceof PasskeyError && error.cause instanceof DOMException && error.cause.name === "InvalidStateError";
    throw account && held ? new PasskeyError("alreadyHeld", { cause: error.cause }) : error;
  });

  const response = credential.response as AuthenticatorAttestationResponse;
  const spki = response.getPublicKey();
  if (!spki) throw new PasskeyError("failed");

  const publicKey = await crypto.subtle.importKey(
    "spki",
    spki,
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"]
  );
  return {
    credentialId: credential.rawId,
    publicKey: await encodePublicKey(publicKey),
    userHandle: encodeBase64(userHandle, true),
    ...held(credential),
  };
}

export async function storePasskey(passkey: Passkey): Promise<void> {
  await set<Passkey>(STORE_KEY, passkey);
}

export function getPasskey(): Promise<Passkey | undefined> {
  return get<Passkey>(STORE_KEY);
}

/** The id a signature by this passkey carries. */
export const passkeyKeyId = async (passkey: Passkey): Promise<string> =>
  keyId(await decodePublicKey(passkey.publicKey));
