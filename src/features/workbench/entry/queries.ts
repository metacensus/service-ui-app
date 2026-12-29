import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused } from "@/features/extraction";

export const analysesQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["analyses", topicId],
    queryFn: () => apiClient.unsigned.listAnalyses({ topicId }),
    retry: retryUnlessRefused,
  });
