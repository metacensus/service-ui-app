import { type CredentialList, decodeBase64 } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";

import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { RETURN_PARAM } from "@/lib/returnPath";
import { routes } from "@/lib/routes";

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

const toKeys = (href: string) => redirect({ to: routes.app.account, hash: "keys", search: { [RETURN_PARAM]: href } });

/** The authenticated layout's gate: an account with no listed key, or whose list cannot be read, reaches only the account page. */
export async function gateKeys(pathname: string, href: string = pathname): Promise<void> {
  const onAccount = pathname === routes.app.account;
  let holdsSecond: boolean;
  try {
    holdsSecond = (await queryClient.ensureQueryData(keysQuery)).length > 0;
  } catch {
    if (onAccount) return;
    throw toKeys(href);
  }
  if (!holdsSecond && !onAccount) throw toKeys(href);
}
