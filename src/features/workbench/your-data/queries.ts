import { keepPreviousData, queryOptions, type QueryClient } from "@tanstack/react-query";
import type { AnalysisFilter } from "@metacensus/library-api";
import { resultQuery, resultsQuery, retryUnlessRefused, vocabulariesQuery } from "@/features/extraction";
import { apiClient } from "@/lib/apiClient";
import { readRunResults } from "./model";

/** The papers a filtered selection holds; `held` is the request as one JSON value, so the key names the selection. */
export const paperPreviewQuery = (topicId: string, held: string | undefined) =>
  queryOptions({
    queryKey: ["workbench-paper-preview", topicId, held],
    queryFn: () => apiClient.unsigned.previewPaperFilter({ topicId, ...(JSON.parse(held!) as { runId: string; schemaVersion: string; filters: AnalysisFilter[] }) }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: retryUnlessRefused,
    refetchOnWindowFocus: false,
  });

/** A stored result never changes, and the key names the run and its schema version; the results are read through the shared queries. */
export const runResultsQuery = (queryClient: QueryClient, topicId: string, runId: string, schemaVersion: string) =>
  queryOptions({
    queryKey: ["workbench-run-results", topicId, runId, schemaVersion],
    queryFn: () =>
      readRunResults(
        {
          listVocabularies: (req) => queryClient.fetchQuery(vocabulariesQuery(req.topicId, req.runId)),
          getResult: (req) => queryClient.fetchQuery(resultQuery(req.topicId, req.runId, req.resultId)),
          listResults: (req) => queryClient.fetchQuery(resultsQuery(req.topicId, req.runId)),
        },
        topicId,
        runId,
        schemaVersion,
      ),
    retry: retryUnlessRefused,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });
