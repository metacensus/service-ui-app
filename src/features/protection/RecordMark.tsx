import { ProtectionMark } from "@metacensus/library-ui";
import type { ComponentProps } from "react";
import { useProtections } from "./useProtections";
import type { SignedRecord } from "./verify";

type RecordMarkProps = {
  record: SignedRecord;
  /** Whose enrolled keys the user signature is checked against: the author the API names, or a vote's voter. */
  signerId: string | undefined;
  /** As `ProtectionMark`'s, where the record's title is someone else's. */
  signer?: string;
};

/** A saved record's `ProtectionMark`, after its maker's name: only what the browser verified, and nothing while it checks. */
export function RecordMark({ record, signerId, signer }: RecordMarkProps) {
  const protections = useProtections(record, signerId);
  return <ProtectionMark {...({ protections, signer, className: "ms-1.5" } satisfies ComponentProps<typeof ProtectionMark>)} />;
}
