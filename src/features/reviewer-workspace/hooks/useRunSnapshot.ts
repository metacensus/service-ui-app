"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRunTerms, useSelectedRun } from "@/features/extraction";
import { fetchManifest } from "../data/api";

export const reviewerWorkspaceQueryKeys = {
  run: (runId: string) => ["reviewer-workspace", runId] as const,
  manifest: (runId: string) =>
    ["reviewer-workspace", runId, "manifest"] as const,
  comments: (runId: string, topicId: string) =>
    [
      "reviewer-workspace",
      runId,
      "comments",
      topicId,
    ] as const,
  schemaIndex: (runId: string) =>
    ["reviewer-workspace", runId, "schema-index"] as const,
};

export function useRunSnapshot(topicId: string) {
  const run = useSelectedRun(topicId).data;
  const runId = run?.id ?? null;
  const queryClient = useQueryClient();
  const enabled = runId !== null;
  const queryRunId = runId ?? "unresolved";

  const manifestQuery = useQuery({
    queryKey: reviewerWorkspaceQueryKeys.manifest(queryRunId),
    queryFn: () => fetchManifest(queryClient, topicId, queryRunId),
    enabled,
  });

  // A failed vocabulary read settles at once: the page shows the terms as unread rather than waiting on retries.
  const { terms, isPending: termsPending } = useRunTerms(topicId, run);

  return {
    runId,
    manifestQuery,
    terms,
    termsPending,
  };
}
