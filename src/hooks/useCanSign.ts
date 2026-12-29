import queryClient from "@/lib/queryClient";
import { keysQuery } from "@/lib/keys";
import { ApiError } from "@metacensus/library-api";
import { useQuery } from "@tanstack/react-query";
import { canSignQuery } from "./keys";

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

export type KeyAttention = "second-key" | "no-device-key";

/**
 * The `KeyAttention` the member's keys call for, `"no-device-key"` first for a session with no key of the account's,
 * since it cannot sign at all, then `"second-key"`; `undefined` while the reads load or when the list cannot be read.
 */
export function useKeyAttention(): KeyAttention | undefined {
  const { data: canSign } = useQuery(canSignQuery, queryClient);
  const { data: listed } = useQuery(keysQuery, queryClient);
  if (canSign === false) return "no-device-key";
  return listed?.length === 0 ? "second-key" : undefined;
}
