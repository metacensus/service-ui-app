import { ProtectionMark, type Protection } from "@metacensus/library-ui";
import { useEffect, useState } from "react";
import { sealProtect, type SealedRecord } from "./seal";

/** A stored record's `ProtectionMark` for the organization's seal: only what the browser verified, and nothing while it checks. */
export function SealMark({ record, contentType }: { record: SealedRecord; contentType: string }) {
  const [checked, setChecked] = useState<{ record: SealedRecord; protections: Protection[] }>();
  useEffect(() => {
    let current = true;
    void sealProtect(record, contentType).then((protections) => current && setChecked({ record, protections }));
    return () => {
      current = false;
    };
  }, [record, contentType]);
  return <ProtectionMark protections={checked?.record === record ? checked.protections : []} className="ms-1.5" />;
}
