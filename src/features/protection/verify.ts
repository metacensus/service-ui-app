import type { Interpretation, Removal, Signature } from "@metacensus/library-api";
import { institutionPolicy, participantPolicy, verifyCountersign, verifyUser } from "@metacensus/library-api/signing";
import type { Protection } from "@metacensus/library-ui";

/** A signed record as the API serves it: what its signatures cover, and the signatures. */
export type SignedRecord = {
  content?: object;
  interpretation?: Interpretation;
  userSignature?: Signature;
  institutionalSignature?: Signature;
  removal?: Removal;
};

/** The content types a user signature is read as. */
const CONTENT_TYPES = ["metacensus.v1.Prop", "metacensus.v1.ProtocolRegistration", "metacensus.v1.Topic", "metacensus.v1.Vote"] as const;

export type ContentType = (typeof CONTENT_TYPES)[number];

export const isContentType = (readAs: string): readAs is ContentType => (CONTENT_TYPES as readonly string[]).includes(readAs);

export type Directory = ReadonlyMap<string, CryptoKey>;

/** The keys a record is checked against: its signer's, and the organization's. */
export type Directories = { user: Directory; institution: Directory };

export const checkable = (
  record: SignedRecord,
  contentType: ContentType
): record is SignedRecord & { content: object; interpretation: Interpretation; userSignature: Signature } =>
  !record.removal && !!record.content && record.interpretation?.contentType === contentType && !!record.userSignature;

/**
 * What protects `record`, read as `contentType`: its user signature, under the signer's key its `keyId` names and a
 * passkey's policy for `origin`, and an organization's countersignature over it, each over the record's own content
 * and interpretation. A signature that fails, a key the directory lacks among them, leaves nothing, as does a record
 * that is not `checkable`.
 */
export async function protectionsOf(
  record: SignedRecord,
  contentType: ContentType,
  keys: Directories,
  origin: string
): Promise<Protection[]> {
  if (!checkable(record, contentType)) return [];
  const { content, interpretation, userSignature, institutionalSignature } = record;
  try {
    const user = keys.user.get(userSignature.keyId);
    if (!user || !(await verifyUser(user, content, interpretation, userSignature, participantPolicy(origin)))) return [];
    if (!institutionalSignature) return ["user-signature"];
    const org = keys.institution.get(institutionalSignature.keyId);
    return org && (await verifyCountersign(org, userSignature, interpretation, institutionalSignature, institutionPolicy()))
      ? ["user-signature", "org-signature"]
      : [];
  } catch {
    // A malformed signature or time throws where a wrong one answers false.
    return [];
  }
}
