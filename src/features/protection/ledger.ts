import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { routes, type Route } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import type { ContentType } from "./verify";

const FAILURE_MEMORY_MS = 60_000;

/**
 * Whether the server answering keeps a ledger, held for the session; `null` where the healthcheck failed, which reads as no
 * ledger and is asked again after a minute. An answer without the field reads as no ledger.
 */
const ledgerQuery = queryOptions({
  queryKey: ["protection", "ledger"],
  queryFn: () =>
    apiClient.healthcheck({}).then(
      (health) => health.ledger === true,
      () => null
    ),
  staleTime: (query) => (query.state.data === null ? FAILURE_MEMORY_MS : Infinity),
  gcTime: Infinity,
});

export const keepsLedger = async (): Promise<boolean> => (await queryClient.fetchQuery(ledgerQuery)) === true;

/** A content type's record is served by the signed routes answering `<Name>Signed`; it is anchored where every one's `form` is `Anchored`. */
export function isAnchored(contentType: ContentType, manifest: readonly Pick<Route, "signed" | "response" | "form">[] = routes): boolean {
  const served = manifest.filter((route) => route.signed && route.response === `${contentType.split(".").pop()}Signed`);
  return served.length > 0 && served.every((route) => route.form === "Anchored");
}
