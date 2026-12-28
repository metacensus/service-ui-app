import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused } from "@/features/extraction";

export const specsQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["analysis-specs", topicId],
    queryFn: () => apiClient.unsigned.listAnalysisSpecs({ topicId }),
    retry: retryUnlessRefused,
  });

export const specQuery = (topicId: string, analysisSpecId: string) =>
  queryOptions({
    queryKey: ["analysis-spec", topicId, analysisSpecId],
    queryFn: () => apiClient.unsigned.getAnalysisSpec({ topicId, analysisSpecId }),
    retry: retryUnlessRefused,
  });
