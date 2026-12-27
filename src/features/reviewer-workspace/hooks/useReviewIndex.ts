"use client";

import { useMemo } from "react";
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import type { Result } from "@metacensus/library-api";
import type { RunTerms } from "@metacensus/library-ui";
import { resultQuery, resultsQuery, reviewSetsQuery, runsQuery, useRunTerms } from "@/features/extraction";
import { openReads } from "../data/api-schema";
import { reviewIndexFromSets, reviewTasksFromSets } from "../data/api-units";
import { reviewTasksFromIndex } from "../model/reviewTasks";

type Status = { isPending: boolean; isError: boolean };

/** Stable, so useQueries keeps its result between renders. */
const combineResults = (reads: UseQueryResult<Result>[]) => ({
  isPending: reads.some((r) => r.isPending),
  isError: reads.some((r) => r.isError && !r.data),
  data: reads.flatMap((r) => (r.data ? [[r.data.paperId, r.data] as const] : [])),
});

/**
 * The run's review index, built once its sets and every paper's result are
 * read, the results through the cache the Schema page fills and as many at once.
 */
export function useReviewIndex(topicId: string, runId: string | null, terms: RunTerms) {
  const queryClient = useQueryClient();
  const enabled = runId !== null;
  const id = runId ?? "";
  const sets = useQuery({ ...reviewSetsQuery(topicId, id), enabled });
  const summaries = useQuery({ ...resultsQuery(topicId, id), enabled });
  const reads = (summaries.data ?? []).map((summary) => resultQuery(topicId, id, summary.id));
  const open = openReads(
    reads.map((options) => {
      const status = queryClient.getQueryState(options.queryKey)?.status;
      return status === "success" || status === "error";
    })
  );
  const results = useQueries({
    queries: reads.map((options, i) => ({ ...options, enabled: open[i] })),
    combine: combineResults,
  });
  const index = useMemo(
    () =>
      runId && sets.data && summaries.data && !results.isPending
        ? reviewIndexFromSets(runId, sets.data, new Map(results.data), terms)
        : null,
    [runId, sets.data, summaries.data, results.isPending, results.data, terms]
  );
  const tasks = useMemo(() => (index ? reviewTasksFromIndex(index) : null), [index]);
  const query: Status = {
    isPending: sets.isPending || summaries.isPending || results.isPending,
    isError: (sets.isError && !sets.data) || (summaries.isError && !summaries.data) || results.isError,
  };
  return { query, index, tasks };
}

/** One paper's task document, from the same cached sets and result. */
export function useReviewTasksDocument(topicId: string, runId: string | null, paperId: string | null) {
  const enabled = runId !== null && paperId !== null;
  const id = runId ?? "";
  const sets = useQuery({ ...reviewSetsQuery(topicId, id), enabled });
  const summaries = useQuery({ ...resultsQuery(topicId, id), enabled });
  const summary = summaries.data?.find((s) => s.paperId === paperId);
  const result = useQuery({ ...resultQuery(topicId, id, summary?.id ?? ""), enabled: summary !== undefined });
  // The run says which fields the paper prints; a run that fails to read leaves that unsaid.
  const run = useQuery({ ...runsQuery(topicId), enabled, select: (runs) => runs.find((r) => r.id === runId) }).data;
  const { terms, isPending: termsPending } = useRunTerms(topicId, run);
  const data = useMemo(
    () => (paperId && sets.data && result.data && !termsPending ? reviewTasksFromSets(paperId, sets.data, result.data, run, terms) : undefined),
    [paperId, sets.data, result.data, run, terms, termsPending]
  );
  return {
    data,
    isPending: sets.isPending || summaries.isPending || (summary !== undefined && result.isPending) || termsPending,
    isError: (sets.isError && !sets.data) || (summaries.isError && !summaries.data) || (result.isError && !result.data),
  };
}
