import { queryOptions, useQuery } from "@tanstack/react-query";
import type { AnalysisCall } from "@metacensus/library-api";
import { retryUnlessRefused } from "@/features/extraction";
import { apiClient } from "@/lib/apiClient";

/** The stats library's call registry, through `ListAnalysisCalls`: each call's sentence, written once beside its parameters. */
export const callsQuery = queryOptions({
  queryKey: ["analysis-calls"],
  queryFn: () => apiClient.listAnalysisCalls({}),
  retry: retryUnlessRefused,
  staleTime: Infinity,
});

/** The registry once read; empty while it loads or when it fails, which leaves each step reading as its call. */
export const useCalls = (): readonly AnalysisCall[] => useQuery(callsQuery).data ?? [];
