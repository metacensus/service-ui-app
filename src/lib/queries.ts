import { decodeBase64 } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "@/lib/apiClient";

/** A login challenge's bytes, and when, by this client's clock, the API stops accepting it. */
export interface HeldChallenge {
  bytes: Uint8Array<ArrayBuffer>;
  expires: number;
}

/** A challenge this close to its expiry is fetched again, so a press never sends one about to lapse. */
const MARGIN_MS = 30_000;

/** The contract's lifetime, the most a challenge is held. */
const LIFETIME_MS = 5 * 60_000;

const untilStale = (challenge: HeldChallenge): number => Math.max(0, challenge.expires - MARGIN_MS - Date.now());

/** Whether `challenge` can still be sent. */
export const fresh = (challenge: HeldChallenge | undefined): challenge is HeldChallenge =>
  challenge !== undefined && untilStale(challenge) > 0;

/**
 * The challenge the log-in page holds before the press, so the press can ask
 * for the passkey before anything awaits: WebKit lets a page start a passkey
 * prompt only within the press's brief activation. It is fetched again as it
 * nears its expiry, and on the page's return to focus once stale; a spent one
 * is invalidated by the page.
 */
export const loginChallengeQuery = queryOptions({
  queryKey: ["login-challenge"],
  queryFn: async (): Promise<HeldChallenge> => {
    const { challenge, expires } = await apiClient.createLoginChallenge({});
    // Its lifetime runs from its arrival, at most the contract's, so a skewed clock shortens it and never lengthens it.
    const arrival = Date.now();
    const lifetime = expires ? Math.min(Date.parse(expires) - arrival, LIFETIME_MS) : LIFETIME_MS;
    return { bytes: decodeBase64(challenge, true), expires: arrival + Math.max(0, lifetime) };
  },
  staleTime: ({ state }) => (state.data ? untilStale(state.data) : 0),
  // One stale on arrival, under a clock far ahead of the server's, waits for the press rather than looping.
  refetchInterval: ({ state }) => (state.data && untilStale(state.data)) || false,
  refetchOnWindowFocus: true,
});
