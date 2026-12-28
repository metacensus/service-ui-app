import { queryOptions, useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { Run } from "@metacensus/library-api";
import type { PdfSource } from "@metacensus/library-ui/pdf";
import { apiClient, is4xx } from "@/lib/apiClient";
import { isRefusal } from "@/features/analysis/model/refusal";
import { fileSource, filesQuery } from "@/features/paper/files";
import { papersQuery, useTopicPapers } from "@/features/papers";
import { resultsIndex, resultsPapers, runResultsData, runSelection, termsOf, type RunResultsData, type RunSelection } from "./runModel";
import { useMemo } from "react";
import { useLocation } from "@tanstack/react-router";

/** A refusal answers the same however often it is asked, as does any other 4xx. */
export const retryUnlessRefused = (count: number, error: Error) => !isRefusal(error) && !is4xx(error) && count < 2;

/** A run's results are stored once, so a page reads them once per visit rather than again on focus. */
const cached = { staleTime: 10 * 60_000, refetchOnWindowFocus: false, retry: retryUnlessRefused } as const;

// Every page reads a run through these, so each read is made once and shared under one key.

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

/** The PDF a run read for a paper, from its publication's live files: the one the run names, else the first; none without a publication or a file. */
export function usePaperPdf({ publicationId, publicationFileId }: { publicationId?: string; publicationFileId: string }): PdfSource | undefined {
  const files = useQuery({ ...filesQuery(publicationId ?? ""), enabled: !!publicationId });
  const live = files.data ?? [];
  const file = live.find((f) => f.id === publicationFileId) ?? live[0];
  return publicationId && file ? fileSource(publicationId, file.id, file.sha256) : undefined;
}

const RUN_PARAM = "run";

const SORT_PARAM = "sort";

export type TitleSort = "ascending" | "descending";

/** The search a link carries to keep the chosen run, empty for the newest sealed run, and the order of the results index's titles. */
export const runSearch = (runId?: string, sort?: TitleSort) => {
  const params = new URLSearchParams();
  if (runId) params.set(RUN_PARAM, runId);
  if (sort) params.set(SORT_PARAM, sort);
  return params.size > 0 ? `?${params}` : "";
};

export const useRunParam = () => new URLSearchParams(useLocation({ select: (location) => location.searchStr })).get(RUN_PARAM) ?? undefined;

/** The order the member chose for the index's titles; `undefined` keeps the run's own. */
export const useSortParam = (): TitleSort | undefined => {
  const sort = new URLSearchParams(useLocation({ select: (location) => location.searchStr })).get(SORT_PARAM);
  return sort === "ascending" || sort === "descending" ? sort : undefined;
};

/** The run the URL's `run` names, or the topic's newest sealed run, and why there is none when there is none. */
export function useRunSelection(topicId: string): UseQueryResult<RunSelection> {
  const runId = useRunParam();
  return useQuery({ ...runsQuery(topicId), select: (runs) => runSelection(runs, runId) });
}

/** The run the URL's `run` names, or the topic's newest sealed run; `null` when the topic has none, or none by that id. */
export function useSelectedRun(topicId: string, enabled = true): UseQueryResult<Run | null> {
  const runId = useRunParam();
  return useQuery({ ...runsQuery(topicId), enabled, select: (runs) => runSelection(runs, runId).run });
}

type Read<T> = Pick<UseQueryResult<T>, "data" | "error" | "isPending"> & { refetch: () => Promise<unknown> };

/** A read that waits on the chosen run: the run's state until it names one, then the read's; `none` for a topic without it. */
function afterRun<T>(run: UseQueryResult<Run | null>, read: Read<T>, none: T) {
  const from = run.data ? read : run;
  return {
    data: run.data === null ? none : read.data,
    error: from.error,
    isPending: run.data !== null && from.isPending,
    refetch: () => void from.refetch(),
  };
}

/** The chosen run's terms, built once from the vocabularies the page reads; a failed read leaves them unread, which shows as such. */
export function useRunTerms(topicId: string, run: Run | null | undefined) {
  const vocabularies = useQuery({ ...vocabulariesQuery(topicId, run?.id ?? ""), enabled: !!run });
  const terms = useMemo(() => termsOf(run ?? undefined, vocabularies.data), [run, vocabularies.data]);
  return { terms, isPending: !!run && vocabularies.isPending };
}

/** The papers the chosen run holds results for; empty for a topic with no run. Nothing is read while `enabled` is false. */
export function useResultsPapers(topicId: string, enabled = true) {
  const run = useSelectedRun(topicId, enabled);
  const runId = run.data?.id ?? "";
  const papers = useQuery({ ...resultsQuery(topicId, runId), enabled: enabled && runId !== "", select: resultsPapers });
  return afterRun(run, papers, []);
}

/** The papers with results, named; pending until both the results and the topic's papers are read. */
export function useResultsIndex(topicId: string) {
  const ids = useResultsPapers(topicId);
  const papers = useQuery(papersQuery(topicId));
  const { name } = useTopicPapers(topicId);
  return {
    data: ids.data && papers.data && resultsIndex(ids.data, name),
    error: ids.error ?? papers.error,
    isPending: ids.isPending || papers.isPending,
    refetch: () => {
      void ids.refetch();
      void papers.refetch();
    },
  };
}

/** One paper's results from the chosen run; `null` for a topic with no run. */
export function useRunResults(topicId: string, paperId: string) {
  const run = useSelectedRun(topicId);
  const runId = run.data?.id ?? "";
  const summaries = useQuery({ ...resultsQuery(topicId, runId), enabled: runId !== "" });
  const summary = summaries.data?.find((s) => s.paperId === paperId);
  const result = useQuery({ ...resultQuery(topicId, runId, summary?.id ?? ""), enabled: summary !== undefined });
  const sets = useQuery({ ...reviewSetsQuery(topicId, runId), enabled: runId !== "" });
  // A paper the run did not read has no summary, so no result to wait on.
  const paperResult = !summaries.isSuccess ? undefined : summary ? result.data : null;
  const read = {
    data: run.data && paperResult !== undefined && sets.isSuccess ? runResultsData(run.data, paperResult, sets.data, paperId) : undefined,
    error: summaries.error ?? result.error ?? sets.error,
    isPending: summaries.isPending || (summary !== undefined && result.isPending) || sets.isPending,
    refetch: () => Promise.all([summaries.refetch(), ...(summary ? [result.refetch()] : []), sets.refetch()]),
  };
  return afterRun<RunResultsData | null>(run, read, null);
}
