import type { Protection } from "@metacensus/library-ui";
import { useEffect, useState } from "react";
import { directoryHolding, institutionKeysQuery, userKeysQuery } from "./keys";
import { protectionsOf, type SignedRecord } from "./verify";

/**
 * What protects `record`, its user signature checked against `signerId`'s enrolled keys and a countersignature
 * against the organization's. An unsigned record reads no keys; a key read that fails counts as unverified.
 */
export async function protect(record: SignedRecord, signerId: string | undefined, origin: string): Promise<Protection[]> {
  const { userSignature, institutionalSignature } = record;
  if (!userSignature || !signerId) return [];
  try {
    const [user, institution] = await Promise.all([
      directoryHolding(userKeysQuery(signerId), userSignature.keyId),
      institutionalSignature ? directoryHolding(institutionKeysQuery, institutionalSignature.keyId) : new Map(),
    ]);
    return await protectionsOf(record, { user, institution }, origin);
  } catch {
    return [];
  }
}

/** `protect` for this page's origin: nothing until the check answers, and nothing from a check of another record. */
export function useProtections(record: SignedRecord, signerId: string | undefined): readonly Protection[] {
  const [checked, setChecked] = useState<{ record: SignedRecord; signerId?: string; protections: Protection[] }>();
  useEffect(() => {
    if (!record.userSignature) return;
    let current = true;
    void protect(record, signerId, window.location.origin).then(
      (protections) => current && setChecked({ record, signerId, protections })
    );
    return () => {
      current = false;
    };
  }, [record, signerId]);
  return checked?.record === record && checked.signerId === signerId ? checked.protections : [];
}
