import type { Protection } from "@metacensus/library-ui";
import { useEffect, useState } from "react";
import { directoryHolding, institutionKeysQuery, userKeysQuery } from "./keys";
import { checkable, protectionsOf, type ContentType, type SignedRecord } from "./verify";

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

/** `protect` for this page's origin: nothing until the check answers, and nothing from a check of another record. */
export function useProtections(record: SignedRecord, contentType: ContentType, signerId: string | undefined): readonly Protection[] {
  type Checked = { record: SignedRecord; contentType: ContentType; signerId?: string; protections: Protection[] };
  const [checked, setChecked] = useState<Checked>();
  useEffect(() => {
    let current = true;
    void protect(record, contentType, signerId, window.location.origin).then(
      (protections) => current && setChecked({ record, contentType, signerId, protections })
    );
    return () => {
      current = false;
    };
  }, [record, contentType, signerId]);
  return checked?.record === record && checked.contentType === contentType && checked.signerId === signerId
    ? checked.protections
    : [];
}
