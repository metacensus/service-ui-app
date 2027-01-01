import { type CredentialList, decodeBase64 } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "@/lib/apiClient";

/**
 * The keys the account enrolled besides the one it signed up with, which `ListKeys`
 * does not list, removed ones among them.
 */
export const keysQuery = queryOptions({
  queryKey: ["keys"],
  queryFn: () => apiClient.listKeys({}),
});

/**
 * The passkey of each key the server holds live for the account, the sign-up key's among them, and its user handle:
 * `keyCount` counts it. Under `["keys"]` so the invalidations of `keysQuery` reach it.
 */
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
 * What the read of `credentialsQuery` says of the account's live keys: `"one"` or `"more"`, `"unread"` when the read
 * failed or lists none, as for an account whose passkeys the store does not hold, and `undefined` while it loads. An
 * unread list is never one key.
 */
export type KeyCount = "one" | "more" | "unread" | undefined;

export function keyCount({ data, isError }: { data?: CredentialList; isError: boolean }): KeyCount {
  if (isError) return "unread";
  if (!data) return undefined;
  if (data.items.length === 0) return "unread";
  return data.items.length > 1 ? "more" : "one";
}
