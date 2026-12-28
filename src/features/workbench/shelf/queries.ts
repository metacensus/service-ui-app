import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused } from "@/features/extraction";

/** One revision of a spec, read through `GetAnalysisSpec` at that revision; a revision never changes once written. */
export const revisionQuery = (topicId: string, analysisSpecId: string, revision: number) =>
  queryOptions({
    queryKey: ["analysis-spec-revision", topicId, analysisSpecId, revision],
    queryFn: () => apiClient.unsigned.getAnalysisSpec({ topicId, analysisSpecId, revision }),
    retry: retryUnlessRefused,
    staleTime: Infinity,
  });
