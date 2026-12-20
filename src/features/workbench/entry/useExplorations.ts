import { useMemo } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { useUsers } from "@/features/members";
import { memberLabel } from "../memberLabel";
import { explorations } from "./model";
import { retryUnlessRefused } from "@/features/extraction";

const specsQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["analysis-specs", topicId],
    queryFn: () => apiClient.unsigned.listAnalysisSpecs({ topicId }),
    retry: retryUnlessRefused,
  });

export const analysesQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["analyses", topicId],
    queryFn: () => apiClient.unsigned.listAnalyses({ topicId }),
    retry: retryUnlessRefused,
  });

/** The topic's past explorations and who owns them. A user the read lacks
 *  shows by id. */
export function useExplorations(topicId: string) {
  const specs = useQuery(specsQuery(topicId));
  const analyses = useQuery(analysesQuery(topicId));
  const users = useUsers();
  const rows = useMemo(
    () => (specs.data && analyses.data ? explorations(specs.data, analyses.data) : undefined),
    [specs.data, analyses.data],
  );
  const failed = specs.isError ? specs : analyses.isError ? analyses : undefined;
  return {
    rows,
    ownerName: (id: string) => memberLabel(users.data, id).label,
    isPending: specs.isPending || analyses.isPending,
    error: failed?.error,
    refetch: () => void Promise.all([specs.refetch(), analyses.refetch()]),
  };
}
