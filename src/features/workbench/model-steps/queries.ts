import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused } from "@/features/extraction";

/** The stats library's call registry, through `ListAnalysisCalls`: each call's sentence, written once beside its parameters. */
export const callsQuery = queryOptions({
  queryKey: ["analysis-calls"],
  queryFn: () => apiClient.listAnalysisCalls({}),
  retry: retryUnlessRefused,
  staleTime: Infinity,
});
