import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { candidateKeys, decodePublicKey, keyId } from "@metacensus/library-api/signing";
import { queryOptions } from "@tanstack/react-query";
import type { Directory } from "./verify";

/** Each key under the `keyId` recomputed from it, never one a listing or a record names. */
const byKeyId = async (keys: readonly CryptoKey[]): Promise<Map<string, CryptoKey>> =>
  new Map(await Promise.all(keys.map(async (key) => [await keyId(key), key] as const)));

/**
 * A member's enrolled keys: those the directory lists and has not removed, and the sign-up key, which it leaves out,
 * recovered from the signature on the member's own record as the candidate whose `keyId` that signature names.
 */
async function userDirectory(userId: string): Promise<Directory> {
  const [listed, { userSignature }] = await Promise.all([
    apiClient.listUserKeys({ userId }),
    apiClient.getUserSigned({ userId }),
  ]);
  const keys = await byKeyId(await Promise.all(listed.filter((key) => !key.removal).map((key) => decodePublicKey(key.publicKey))));
  const signUp = userSignature?.assertion && (await byKeyId(await candidateKeys(userSignature.assertion))).get(userSignature.keyId);
  if (signUp) keys.set(userSignature.keyId, signUp);
  return keys;
}

/** The organization's keys, each under the `keyId` recomputed from it. */
async function institutionDirectory(): Promise<Directory> {
  const keys = await apiClient.unsigned.listInstitutionKeys({});
  return byKeyId(await Promise.all(keys.map((key) => decodePublicKey(key.publicKey))));
}

// A directory is read once a page, however many records its keys signed; `directoryHolding` reads it again.
export const userKeysQuery = (userId: string) =>
  queryOptions({ queryKey: ["protection", "user", userId], queryFn: () => userDirectory(userId), staleTime: Infinity });

export const institutionKeysQuery = queryOptions({
  queryKey: ["protection", "institution"],
  queryFn: institutionDirectory,
  staleTime: Infinity,
});

/** The directory `query` reads, read once more if it lacks `keyId`, as it does a key enrolled since. */
export async function directoryHolding(
  query: ReturnType<typeof userKeysQuery> | typeof institutionKeysQuery,
  keyId: string
): Promise<Directory> {
  const held = await queryClient.fetchQuery(query);
  return held.has(keyId) ? held : queryClient.fetchQuery({ ...query, staleTime: 0 });
}
