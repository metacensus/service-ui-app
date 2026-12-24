import { getPasskey, passkeyKeyId } from "@/lib/passkey";
import { accountKeyId } from "@/lib/passkeyLogin";
import queryClient from "@/lib/queryClient";
import { keysQuery } from "@/lib/keys";
import { ApiError } from "@metacensus/library-api";
import { queryOptions, useQuery } from "@tanstack/react-query";

/**
 * Whether this session holds a key the signed-in account holds: the one it
 * signed up with, or one `ListKeys` lists.
 * Sign-up and log-in clear the cache, a write the API rejects reads it again,
 * and so does a return to the window, which sees another tab's sign-up.
 */
export const canSignQuery = queryOptions({
  queryKey: ["can-sign"],
  queryFn: async (): Promise<boolean> => {
    const passkey = await getPasskey();
    if (!passkey) return false;
    if ((await passkeyKeyId(passkey)) === (await accountKeyId())) return true;
    const listed = await queryClient.ensureQueryData(keysQuery);
    return listed.some((key) => key.publicKey === passkey.publicKey);
  },
  staleTime: Infinity,
  refetchOnWindowFocus: "always",
});

/** A rejected write may be a signature by a key the account no longer matches, so read again. */
export function recheckSigning(error: unknown): void {
  if (error instanceof ApiError) void queryClient.invalidateQueries({ queryKey: canSignQuery.queryKey });
}

// The write controls' mutations all run through this client.
queryClient.getMutationCache().subscribe((event) => {
  if (event.type === "updated" && event.action.type === "error") recheckSigning(event.action.error);
});

/**
 * False only once the reads say this session can't sign for the account. While
 * they load, or when they fail, it is true: the signer still refuses a session
 * with no key, and the API a signature by another account's. It reads the
 * app's one client, so a write control needs no provider above it.
 */
export const useCanSign = (): boolean => useQuery(canSignQuery, queryClient).data ?? true;

/**
 * Whether the member's keys need attention: the account lists no key, or this
 * session cannot sign. A list that cannot be read counts as none, as the gate
 * treats it; a read still under way is not yet a reason.
 */
export function keysNeedAttention(keys: { data?: unknown[]; isError: boolean }, canSign: boolean | undefined): boolean {
  return keys.isError || keys.data?.length === 0 || canSign === false;
}

/** The mark's reader: `keysNeedAttention` over the app's one client's reads of the keys and of signing. */
export const useKeysNeedAttention = (): boolean =>
  keysNeedAttention(useQuery(keysQuery, queryClient), useQuery(canSignQuery, queryClient).data);
