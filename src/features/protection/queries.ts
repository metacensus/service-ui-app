import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";

const FAILURE_MEMORY_MS = 60_000;

/**
 * Whether the server answering keeps a ledger, held for the session; `null` where the healthcheck failed, which reads as no
 * ledger and is asked again after a minute. An answer without the field reads as no ledger.
 */
export const ledgerQuery = queryOptions({
  queryKey: ["protection", "ledger"],
  queryFn: () =>
    apiClient.healthcheck({}).then(
      (health) => health.ledger === true,
      () => null
    ),
  staleTime: (query) => (query.state.data === null ? FAILURE_MEMORY_MS : Infinity),
  gcTime: Infinity,
});
