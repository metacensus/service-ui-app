import { decodeBase64 } from "@metacensus/library-api";
import { decodePublicKey, FLAG_BE, FLAG_BS, keyId } from "@metacensus/library-api/signing";
import { isSignUpKey, sessionKeyQuery } from "@/hooks/keys";
import { apiClient } from "@/lib/apiClient";
import { keysQuery } from "@/lib/keys";
import queryClient from "@/lib/queryClient";

export type ThisDevice = { signUp: boolean; publicKey: string } | null;

export const thisDeviceQuery = {
  queryKey: ["this-device-key"],
  queryFn: async (): Promise<ThisDevice> => {
    const passkey = await queryClient.ensureQueryData(sessionKeyQuery);
    return passkey ? { publicKey: passkey.publicKey, signUp: await isSignUpKey(passkey) } : null;
  },
  staleTime: Infinity,
};

export type Custody = "Synced" | "Not yet synced" | "One device only";

/** The flags are those at signing time: a key's backup state can change afterwards. */
export function custodyOf(authenticatorData: string): Custody | undefined {
  const bytes = decodeBase64(authenticatorData, true);
  if (bytes.length < 33) return undefined;
  const flags = bytes[32];
  if (!(flags & FLAG_BE)) return "One device only";
  return flags & FLAG_BS ? "Synced" : "Not yet synced";
}

export interface SignedKeys {
  /** The key id each signature names, `Signature.key_id`: the sign-up key's, and each listed key's by its record id. */
  ids: { signUp?: string; listed: Record<string, string> };
  custody: { signUp?: Custody; listed: Record<string, Custody> };
}

/** A listed record's `userSignature` is its voucher's, so an added key's custody is known only where it vouched for a later key. */
export async function readSignedKeys(): Promise<SignedKeys> {
  const [self, signed] = await Promise.all([apiClient.getSelfSigned({}), apiClient.listKeysSigned({})]);
  const newest = new Map<string, { at: number; custody: Custody }>();
  for (const signature of [self.userSignature, ...signed.map((key) => key.userSignature)]) {
    if (!signature?.assertion) continue;
    const custody = custodyOf(signature.assertion.authenticatorData);
    const at = Date.parse(signature.time ?? "") || 0;
    if (custody && at >= (newest.get(signature.keyId)?.at ?? -1)) newest.set(signature.keyId, { at, custody });
  }
  const ids: Record<string, string> = {};
  const listed: Record<string, Custody> = {};
  for (const key of signed) {
    if (!key.content) continue;
    try {
      ids[key.id] = await keyId(await decodePublicKey(key.content.publicKey));
    } catch {
      // A record that will not decode loses only its own id and custody.
      continue;
    }
    const custody = newest.get(ids[key.id])?.custody;
    if (custody) listed[key.id] = custody;
  }
  const selfKey = self.userSignature?.keyId;
  return { ids: { signUp: selfKey, listed: ids }, custody: { signUp: selfKey ? newest.get(selfKey)?.custody : undefined, listed } };
}

// Under `["keys"]` so the invalidations of `keysQuery` reach it.
export const signedKeysQuery = { queryKey: [...keysQuery.queryKey, "signed"], queryFn: readSignedKeys };
