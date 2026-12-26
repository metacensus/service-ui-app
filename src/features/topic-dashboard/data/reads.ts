import {
  judgmentsQuery,
  readExtractionTab,
  resultsQuery,
  reviewSetsQuery,
  runsQuery,
  useResultsPapers,
  useRunParam,
  useSelectedRun,
  type ExtractionTab,
} from "@/features/extraction";
import { latestSealed } from "@metacensus/library-ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { resultRows, reviewProgress } from "../model";
import { retryFailed, type Read } from "./read";

/** One part of what the dashboard shows of the run, with the reads it waits on and nothing more. */
export type Part<T> = Read & { data: T | undefined };

/**
 * The topic's selected run, and the parts shown of it: its papers' outcomes from the run itself, its result rows, and its
 * review progress. Each part waits on, and fails with, only its own reads and the run's.
 */
export const useExtraction = (topicId: string) => {
  const selected = useSelectedRun(topicId);
  const run = selected.data;
  const allRuns = useQuery(runsQuery(topicId)).data;
  const urlRun = useRunParam();
  const runId = run?.id ?? "";
  const enabled = runId !== "";
  const [results, reviewSets, judgments] = useQueries({
    queries: [
      { ...resultsQuery(topicId, runId), enabled },
      { ...reviewSetsQuery(topicId, runId), enabled },
      { ...judgmentsQuery(topicId, runId), enabled },
    ],
  });
  const part = <T,>(reads: readonly Read[], data: T | undefined): Part<T> => {
    const all = [selected, ...reads];
    return {
      data,
      // A topic with no run has nothing to wait on.
      isPending: run !== null && all.some((read) => read.isPending),
      isError: all.some((read) => read.isError),
      refetch: retryFailed(all),
    };
  };
  return {
    /** The selected run: undefined until read, null for a topic with none. */
    run,
    /** True when the URL names a run the topic lacks. */
    unknownRun: run === null && urlRun !== undefined,
    /** True when the topic has runs and none is sealed. */
    noneSealed: allRuns !== undefined && allRuns.length > 0 && latestSealed(allRuns) === null,
    /** The read of the runs, which every part waits on. */
    read: selected,
    rows: part([results], results.data && resultRows(results.data)),
    review: part([reviewSets, judgments], run && reviewSets.data && judgments.data ? reviewProgress(run, reviewSets.data, judgments.data) : undefined),
  };
};

export type Extraction = ReturnType<typeof useExtraction>;

/** The tab the dashboard's links into Extraction open: the one used last on this topic, and Review where Results is kept but the selected run has none, as the flow nav does. */
export const useExtractionTab = (topicId: string): ExtractionTab => {
  const kept = readExtractionTab(localStorage, topicId);
  const hasResults = (useResultsPapers(topicId).data?.length ?? 0) > 0;
  return kept === "results" && !hasResults ? "review" : kept;
};
