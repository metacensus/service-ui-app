import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { routes, type Route } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import type { ContentType } from "./verify";

/** Whether the server answering keeps a ledger, held for the session. */
export const healthcheckQuery = queryOptions({
  queryKey: ["protection", "healthcheck"],
  queryFn: () => apiClient.healthcheck({}),
  staleTime: Infinity,
  gcTime: Infinity,
});

const FAILURE_MEMORY_MS = 60_000;
const failureKey = ["protection", "healthcheck", "failed"];

/**
 * A failed healthcheck, or an answer without the field, reads as no ledger. A failure is remembered for a minute, within
 * which no request is made; after it the next record asks again.
 */
export async function keepsLedger(): Promise<boolean> {
  const failed = queryClient.getQueryState(failureKey);
  if (failed && Date.now() - failed.dataUpdatedAt < FAILURE_MEMORY_MS) return false;
  try {
    return (await queryClient.fetchQuery(healthcheckQuery)).ledger === true;
  } catch {
    queryClient.setQueryData(failureKey, true);
    return false;
  }
}

/**
 * A content type's record is served by the signed routes answering `<Name>Signed`; the manifest's `form` on them says how it is
 * protected. It is anchored only where there are such routes and every one is `Anchored`.
 */
export function isAnchored(contentType: ContentType, manifest: readonly Pick<Route, "signed" | "response" | "form">[] = routes): boolean {
  const served = manifest.filter((route) => route.signed && route.response === `${contentType.split(".").pop()}Signed`);
  return served.length > 0 && served.every((route) => route.form === "Anchored");
}
