import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { routes } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import type { ContentType } from "./verify";

/** Whether the server answering keeps a ledger, read once a session. */
export const healthcheckQuery = queryOptions({
  queryKey: ["protection", "healthcheck"],
  queryFn: () => apiClient.healthcheck({}),
  staleTime: Infinity,
});

/** A failed healthcheck, or an answer without the field, reads as no ledger. */
export async function keepsLedger(): Promise<boolean> {
  try {
    return (await queryClient.fetchQuery(healthcheckQuery)).ledger === true;
  } catch {
    return false;
  }
}

/** A content type's record is served by the signed routes answering `<Name>Signed`; the manifest's `form` on them says how it is protected. */
export const isAnchored = (contentType: ContentType): boolean =>
  routes.some((route) => route.signed && route.response === `${contentType.split(".").pop()}Signed` && route.form === "Anchored");
