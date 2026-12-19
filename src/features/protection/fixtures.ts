import type { Interpretation, Signature } from "@metacensus/library-api";
import {
  assert,
  authenticatorData,
  countersignChallenge,
  encodePublicKey,
  FLAG_UP,
  FLAG_UV,
  generateKeyPair,
  interpretation,
  keyId,
  signingTime,
  TYPE_COUNTERSIGN,
  TYPE_GET,
  userChallenge,
} from "@metacensus/library-api/signing";

// Records signed the way a member's passkey and the organization's key sign them, for the tests and the browser specs.

/** A key that signs: its pair, its `keyId`, and its public half as the contract carries it. */
export type Signer = { keys: CryptoKeyPair; keyId: string; publicKey: string };

export async function signer(): Promise<Signer> {
  const keys = await generateKeyPair();
  return { keys, keyId: await keyId(keys.publicKey), publicKey: await encodePublicKey(keys.publicKey) };
}

const time = signingTime(new Date("2026-12-01T09:00:00Z"));

/** `content` signed by a member's passkey at `origin`, user-verified unless `flags` says otherwise. */
export async function signed<C>(
  by: Signer,
  content: C,
  contentType: string,
  { origin, flags = FLAG_UP | FLAG_UV }: { origin: string; flags?: number }
) {
  const interp = interpretation(contentType);
  const challenge = await userChallenge(content, interp, by.keyId, time);
  const authData = await authenticatorData(new URL(origin).hostname, flags);
  const assertion = await assert(by.keys.privateKey, challenge, authData, { type: TYPE_GET, origin });
  return { content, interpretation: interp, userSignature: { keyId: by.keyId, time, assertion } satisfies Signature };
}

/** The organization's countersignature over `userSignature`. */
export async function countersigned(by: Signer, userSignature: Signature, interp: Interpretation): Promise<Signature> {
  const challenge = await countersignChallenge(userSignature, interp, by.keyId, time);
  const assertion = await assert(by.keys.privateKey, challenge, await authenticatorData("metacensus", 0), { type: TYPE_COUNTERSIGN });
  return { keyId: by.keyId, time, assertion };
}
