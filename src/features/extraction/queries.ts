import { ApiError } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import { isRefusal } from "@/features/analysis/model/refusal";
import { apiClient, is4xx } from "@/lib/apiClient";

/** A refusal answers the same however often it is asked, as does any other 4xx. */
export const retryUnlessRefused = (count: number, error: Error) => !isRefusal(error) && !is4xx(error) && count < 2;

/** A run's results are stored once, so a page reads them once per visit rather than again on focus. */
const cached = { staleTime: 10 * 60_000, refetchOnWindowFocus: false, retry: retryUnlessRefused } as const;

/** The topic's runs. */
export const runsQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["runs", topicId],
    queryFn: () => apiClient.unsigned.listRuns({ topicId }),
    ...cached,
  });

/** A run's result summaries, one per paper and schema version it read. */
export const resultsQuery = (topicId: string, runId: string) =>
  queryOptions({
    queryKey: ["run-results", topicId, runId],
    queryFn: () => apiClient.unsigned.listResults({ topicId, runId }),
    ...cached,
  });

/** A run's vocabularies are stored once, so every reader of them shares one read per visit. */
export const vocabulariesQuery = (topicId: string, runId: string) =>
  queryOptions({
    queryKey: ["run-vocabularies", topicId, runId],
    queryFn: () => apiClient.unsigned.listVocabularies({ topicId, runId }),
    ...cached,
  });

/** One result, its rows and evidence. */
export const resultQuery = (topicId: string, runId: string, resultId: string) =>
  queryOptions({
    queryKey: ["run-result", topicId, runId, resultId],
    queryFn: () => apiClient.unsigned.getResult({ topicId, runId, resultId }),
    ...cached,
  });

/** One read of megabytes per run, its sets as the run left them. */
export const reviewSetsQuery = (topicId: string, runId: string) =>
  queryOptions({
    queryKey: ["run-review-sets", topicId, runId],
    queryFn: () => apiClient.unsigned.listReviewSets({ topicId, runId }),
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: retryUnlessRefused,
  });

/** The approved version's routes are not served: a 501. A 503 is an error to retry, never a silent fall back to every paper. */
export const isNotServed = (error: unknown): boolean => error instanceof ApiError && error.status === 501;

/** The run's latest approved version; revision 0 where no member has saved one. */
export const approvedRunQuery = (topicId: string, runId: string) =>
  queryOptions({
    queryKey: ["approved-run", topicId, runId],
    queryFn: () => apiClient.unsigned.getApprovedRun({ topicId, runId }),
    retry: (count, error) => !isNotServed(error) && retryUnlessRefused(count, error),
  });

/** Every member's judgments on a run, oldest first. */
export const judgmentsQuery = (topicId: string, runId: string) =>
  queryOptions({
    queryKey: ["run-judgments", topicId, runId],
    queryFn: () => apiClient.unsigned.listJudgments({ topicId, runId }),
    retry: retryUnlessRefused,
  });

/** The publication of a paper the run read. */
export const resultsPaperQuery = (topicId: string, paperId: string) =>
  queryOptions({
    queryKey: ["extraction-paper", topicId, paperId],
    queryFn: async () => {
      const paper = await apiClient.unsigned.getPaper({ topicId, paperId });
      return apiClient.unsigned.getPublication({ publicationId: paper.publicationId });
    },
  });
