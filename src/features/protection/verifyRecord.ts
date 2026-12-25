import type { SignedRecordShape, Protection } from "@metacensus/library-ui";
import { isAnchored, keepsLedger } from "./ledger";
import { directoryHolding, institutionKeysQuery, userKeysQuery } from "./keys";
import { sealProtect, type SealedRecord } from "./seal";
import { checkable, isContentType, protectionsOf, type ContentType, type SignedRecord } from "./verify";

/**
 * What protects `record`, read as `contentType`, its user signature checked against `signerId`'s enrolled keys and a
 * countersignature against the organization's. A record that is not `checkable` reads no keys; a key read that fails counts as unverified.
 */
export async function protect(
  record: SignedRecord,
  contentType: ContentType,
  signerId: string | undefined,
  origin: string
): Promise<Protection[]> {
  if (!checkable(record, contentType) || !signerId) return [];
  const { userSignature, institutionalSignature } = record;
  try {
    const [user, institution] = await Promise.all([
      directoryHolding(userKeysQuery(signerId), userSignature.keyId),
      institutionalSignature ? directoryHolding(institutionKeysQuery, institutionalSignature.keyId) : new Map(),
    ]);
    return await protectionsOf(record, contentType, { user, institution }, origin);
  } catch {
    return [];
  }
}

/**
 * The record as the API serves it, which `SignedRecordShape` narrows to the fields the mark reads: the verifier needs the whole
 * signatures and interpretation, and the signer's id, which the shape leaves out.
 */
type Served = SignedRecord & SealedRecord & { authorId?: string; content?: { userId?: string } };

/**
 * The app's `VerifyRecord`: a record the organization sealed is checked as `sealProtect` checks it; any other as `protect` does,
 * against the keys of its signer, the `authorId` the API names or a vote's `content.userId`. A `readAs` neither reads protects nothing.
 * An anchored record whose signatures verify also draws `hash-chain` where the server keeps a ledger.
 */
export async function verifyRecord(record: SignedRecordShape, readAs: string): Promise<readonly Protection[]> {
  const served = record as Served;
  if (served.seal) return served.id ? sealProtect(served, readAs) : [];
  if (!isContentType(readAs)) return [];
  const signerId = readAs === "metacensus.v1.Vote" ? served.content?.userId : served.authorId;
  const protections = await protect(served, readAs, signerId, window.location.origin);
  return protections.length > 0 && isAnchored(readAs) && (await keepsLedger()) ? [...protections, "hash-chain"] : protections;
}
