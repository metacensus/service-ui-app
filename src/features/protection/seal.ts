import type { Seal } from "@metacensus/library-api";
import { leaf, sealPolicy, verifyUser } from "@metacensus/library-api/signing";
import type { Protection } from "@metacensus/library-ui";
import { directoryHolding, institutionKeysQuery } from "./keys";
import type { Directory } from "./verify";

/** A record MetaCensus sealed as it stored it: its id, and the seal over a set holding its digest. */
export type SealedRecord = { id: string; seal?: Seal };

const SEAL_SET = "metacensus.v1.SealSet";

/**
 * What protects `record`, read as `contentType`: `org-seal`, the organization's seal, when its set is exactly one entry, the record's own digest
 * under that type and id, and its signature verifies under the organization key it names and the seal policy.
 * A seal that fails, a key the directory lacks among them, leaves nothing, as does a record with no seal.
 */
export async function sealProtectionsOf(record: SealedRecord, contentType: string, institution: Directory): Promise<Protection[]> {
  const { seal } = record;
  if (!seal?.content || !seal.interpretation || !seal.institutionalSignature) return [];
  const { content, interpretation, institutionalSignature } = seal;
  if (interpretation.contentType !== SEAL_SET) return [];
  try {
    const digest = await leaf({ ...record });
    const [only, ...rest] = content.entries;
    if (rest.length > 0 || only?.contentType !== contentType || only.id !== record.id || only.sha256 !== digest) return [];
    const key = institution.get(institutionalSignature.keyId);
    return key && (await verifyUser(key, content, interpretation, institutionalSignature, sealPolicy())) ? ["org-seal"] : [];
  } catch {
    // A malformed signature or time throws where a wrong one answers false.
    return [];
  }
}

/** `sealProtectionsOf` against the organization's keys, read once a page; a key read that fails counts as unverified. */
export async function sealProtect(record: SealedRecord, contentType: string): Promise<Protection[]> {
  const keyId = record.seal?.institutionalSignature?.keyId;
  if (!keyId) return [];
  try {
    return await sealProtectionsOf(record, contentType, await directoryHolding(institutionKeysQuery, keyId));
  } catch {
    return [];
  }
}
