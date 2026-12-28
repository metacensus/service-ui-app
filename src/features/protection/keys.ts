import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { candidateKeys, decodePublicKey, keyId } from "@metacensus/library-api/signing";
import { queryOptions } from "@tanstack/react-query";
import type { Directory } from "./verify";

/** Each key under the `keyId` recomputed from it, never one a listing or a record names. */
const byKeyId = async (keys: readonly CryptoKey[]): Promise<Map<string, CryptoKey>> =>
  new Map(await Promise.all(keys.map(async (key) => [await keyId(key), key] as const)));

/** The keys the directory lists for a member and has not removed. */
async function listedKeys(userId: string) {
  const listed = await apiClient.listUserKeys({ userId });
  return byKeyId(await Promise.all(listed.filter((key) => !key.removal).map((key) => decodePublicKey(key.publicKey))));
}

/**
 * The sign-up key, which the list leaves out, recovered from the signature on the member's own record as the
 * candidate whose `keyId` that signature names.
 */
async function signUpKey(userId: string): Promise<[string, CryptoKey] | undefined> {
  const { userSignature } = await apiClient.getUserSigned({ userId });
  if (!userSignature?.assertion) return undefined;
  const key = (await byKeyId(await candidateKeys(userSignature.assertion))).get(userSignature.keyId);
  return key && [userSignature.keyId, key];
}

/** A member's enrolled keys: the listed and the sign-up key, each kept when the other's read fails. */
async function userDirectory(userId: string): Promise<Directory> {
  const [listed, signUp] = await Promise.allSettled([listedKeys(userId), signUpKey(userId)]);
  if (listed.status === "rejected" && signUp.status === "rejected") throw listed.reason;
  const keys = listed.status === "fulfilled" ? listed.value : new Map<string, CryptoKey>();
  if (signUp.status === "fulfilled" && signUp.value) keys.set(...signUp.value);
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

/** The directory `query` reads, read once more if it lacks `id`, as it does a key enrolled since. */
export async function directoryHolding(
  query: ReturnType<typeof userKeysQuery> | typeof institutionKeysQuery,
  id: string
): Promise<Directory> {
  const held = await queryClient.fetchQuery(query);
  return held.has(id) ? held : queryClient.fetchQuery({ ...query, staleTime: 0 });
}

const FAILURE_MEMORY_MS = 60_000;

/**
 * Whether the server answering keeps a ledger, held for the session; `null` where the healthcheck failed, which reads as no
 * ledger and is asked again after a minute. An answer without the field reads as no ledger.
 */
export const ledgerQuery = queryOptions({
  queryKey: ["protection", "ledger"],
  queryFn: () =>
    apiClient.healthcheck({}).then(
      (health) => health.ledger === true,
      () => null
    ),
  staleTime: (query) => (query.state.data === null ? FAILURE_MEMORY_MS : Infinity),
  gcTime: Infinity,
});
