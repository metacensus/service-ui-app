import { queryOptions } from "@tanstack/react-query";
import { Analysis_Status, type Analysis } from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused } from "@/features/extraction";

/** How often a running analysis is read again, in ms; the contract streams nothing. */
export const POLL_MS = 1500;

export const isRunning = (analysis: Analysis | undefined) => analysis?.status === Analysis_Status.Running;

/** One analysis, read again every `POLL_MS` until it is no longer `Running`. */
export const analysisQuery = (topicId: string, analysisId: string) =>
  queryOptions({
    queryKey: ["analysis", topicId, analysisId],
    queryFn: () => apiClient.unsigned.getAnalysis({ topicId, analysisId }),
    retry: retryUnlessRefused,
    refetchInterval: (query) => (isRunning(query.state.data) ? POLL_MS : false),
  });
