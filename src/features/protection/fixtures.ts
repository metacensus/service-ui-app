import type { Interpretation, Seal, Signature } from "@metacensus/library-api";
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
  leaf,
  signingTime,
  TYPE_COUNTERSIGN,
  TYPE_GET,
  TYPE_SEAL,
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

/** `record` as MetaCensus seals it: a set holding its digest under `contentType`, signed by the organization's key. */
export async function sealed<R extends { id: string }>(by: Signer, record: R, contentType: string): Promise<R & { seal: Seal }> {
  const content = { entries: [{ contentType, id: record.id, sha256: await leaf({ ...record }) }] };
  const interp = interpretation("metacensus.v1.SealSet");
  const challenge = await userChallenge(content, interp, by.keyId, time);
  const assertion = await assert(by.keys.privateKey, challenge, await authenticatorData("metacensus", 0), { type: TYPE_SEAL });
  return { ...record, seal: { content, interpretation: interp, institutionalSignature: { keyId: by.keyId, time, assertion } } };
}
