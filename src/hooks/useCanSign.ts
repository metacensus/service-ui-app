import queryClient from "@/lib/queryClient";
import { keyCount, keysQuery, revocationsQuery } from "@/lib/keys";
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

/** Whether this session signs for the account: `"yes"` or `"no"` once the reads say so, `"checking"` while they load, `"unread"` when they fail. */
export type CanSign = "yes" | "no" | "checking" | "unread";

/** The `CanSign` a read of `canSignQuery` says. */
export const canSignOf = ({ data, isError }: { data?: boolean; isError: boolean }): CanSign =>
  data === undefined ? (isError ? "unread" : "checking") : data ? "yes" : "no";

/** This session's `CanSign`. It reads the app's one client, so a write control needs no provider above it. */
export const useCanSign = (): CanSign => canSignOf(useQuery(canSignQuery, queryClient));

export type KeyAttention = "second-key" | "no-device-key";

/**
 * The `KeyAttention` the member's keys call for, `"no-device-key"` first for a session with no key of the account's,
 * since it cannot sign at all, then `"second-key"`; `undefined` while the reads load or when the list cannot be read.
 */
export function useKeyAttention(): KeyAttention | undefined {
  const canSign = useCanSign();
  const count = keyCount(useQuery(keysQuery, queryClient), useQuery(revocationsQuery, queryClient));
  if (canSign === "no") return "no-device-key";
  return count === "one" ? "second-key" : undefined;
}
