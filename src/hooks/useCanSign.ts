import { getPasskey, type Passkey, passkeyKeyId } from "@/lib/passkey";
import { accountKeyId } from "@/lib/passkeyLogin";
import queryClient from "@/lib/queryClient";
import { keysQuery } from "@/lib/keys";
import { ApiError } from "@metacensus/library-api";
import { queryOptions, useQuery } from "@tanstack/react-query";

/** Whether `passkey` is the key the account signed up with, which `ListKeys` does not list. */
export async function isSignUpKey(passkey: Passkey): Promise<boolean> {
  return (await passkeyKeyId(passkey)) === (await accountKeyId());
}

/** Which of the account's keys `passkey` is: the one it signed up with, a listed one, or neither. */
export async function keyHeld(passkey: Passkey): Promise<"signUp" | "listed" | undefined> {
  if (await isSignUpKey(passkey)) return "signUp";
  const listed = await queryClient.ensureQueryData(keysQuery);
  return listed.some((key) => key.publicKey === passkey.publicKey) ? "listed" : undefined;
}

/**
 * Whether this session holds a key the signed-in account holds.
 * Sign-up and log-in clear the cache, a write the API rejects reads it again,
 * and so does a return to the window, which sees another tab's sign-up.
 */
export const canSignQuery = queryOptions({
  queryKey: ["can-sign"],
  queryFn: async (): Promise<boolean> => {
    const passkey = await getPasskey();
    return passkey ? (await keyHeld(passkey)) !== undefined : false;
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

/** What the member's keys need: a second key when the account lists none, or a key on this device when this session cannot sign. */
export type KeyAttention = "second-key" | "no-device-key";

/**
 * Whether the member's keys need attention, and which way. A session with no key of the account's is told first,
 * since it cannot sign at all. Nothing is claimed while the reads load or when the list cannot be read.
 */
export function useKeyAttention(): KeyAttention | undefined {
  const { data: canSign } = useQuery(canSignQuery, queryClient);
  const { data: listed } = useQuery(keysQuery, queryClient);
  if (canSign === false) return "no-device-key";
  return listed?.length === 0 ? "second-key" : undefined;
}
