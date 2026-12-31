import { type CredentialList, decodeBase64 } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "@/lib/apiClient";

/**
 * The keys the account holds besides the one it signed up with, which `ListKeys`
 * does not list: an empty list is an account with one key.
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
 * What a read of `keysQuery` says of the account's keys: `"one"` when it lists none besides the sign-up key, `"more"`
 * when it lists any, `"unread"` when the read failed, and `undefined` while it loads. An unread list is never one key.
 */
export type KeyCount = "one" | "more" | "unread" | undefined;

export const keyCount = ({ data, isError }: { data?: unknown[]; isError: boolean }): KeyCount =>
  isError ? "unread" : data === undefined ? undefined : data.length === 0 ? "one" : "more";
