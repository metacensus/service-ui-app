import { type CredentialList, decodeBase64, type KeyRevocationRecord } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "@/lib/apiClient";

/**
 * The keys the account enrolled besides the one it signed up with, which `ListKeys`
 * does not list, removed ones among them: `keyCount` reads it with the revocations.
 */
export const keysQuery = queryOptions({
  queryKey: ["keys"],
  queryFn: () => apiClient.listKeys({}),
});

/** The account's passkeys and its user handle, under `["keys"]` so the invalidations of `keysQuery` reach it. */
export const credentialsQuery = queryOptions({
  queryKey: [...keysQuery.queryKey, "credentials"],
  queryFn: () => apiClient.unsigned.listCredentials({}),
});

/** `list` when its user handle is base64url of 1 to 64 bytes, as `SignUpRequest.user_handle` is, so a new key can be created under it. */
export function accountOf(list?: CredentialList): CredentialList | undefined {
  if (!list) return undefined;
  try {
    const { length } = decodeBase64(list.userHandle, true);
    return length >= 1 && length <= 64 ? list : undefined;
  } catch {
    return undefined;
  }
}

/** The account's revocations, oldest first; under `["keys"]` so the invalidations of `keysQuery` reach it. */
export const revocationsQuery = queryOptions({
  queryKey: [...keysQuery.queryKey, "revocations"],
  queryFn: () => apiClient.listKeyRevocations({}),
});

/**
 * What the reads of `keysQuery` and `revocationsQuery` say of the account's live keys: `"one"` when the sign-up key and
 * the listed keys, less each key a revocation names, are one, `"more"` when they are more, `"unread"` when a read it
 * needs failed, and `undefined` while one loads. An unread list is never one key.
 */
export type KeyCount = "one" | "more" | "unread" | undefined;

type Read<T> = { data?: T[]; isError: boolean };

export function keyCount(keys: Read<unknown>, revocations: Read<KeyRevocationRecord>): KeyCount {
  if (keys.isError) return "unread";
  if (!keys.data) return undefined;
  // With none listed, the sign-up key is the only key, and the server keeps one live, so the revocations add nothing.
  if (keys.data.length === 0) return "one";
  if (revocations.isError) return "unread";
  if (!revocations.data) return undefined;
  // A revocation names only keys of the account not already revoked, so each named id is one key fewer.
  const revoked = new Set(revocations.data.flatMap((revocation) => revocation.keyIds ?? []));
  return 1 + keys.data.length - revoked.size > 1 ? "more" : "one";
}
