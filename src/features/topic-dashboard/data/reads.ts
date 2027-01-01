import {
  judgmentsQuery,
  resultsQuery,
  reviewSetsQuery,
  useRunSelection,
} from "@/features/extraction";
import { useQueries } from "@tanstack/react-query";
import { resultRows, reviewProgress } from "../model";
import { retryFailed, type Read } from "./read";

/** One part of what the dashboard shows of the run, with the reads it waits on and nothing more. */
export type Part<T> = Read & { data: T | undefined };

/**
 * The topic's selected run, and the parts shown of it: its papers' outcomes from the run itself, its result rows, and its
 * review progress. Each part waits on, and fails with, only its own reads and the run's.
 */
export const useExtraction = (topicId: string) => {
  const selected = useRunSelection(topicId);
  const run = selected.data?.run;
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
      isFetching: all.some((read) => read.isFetching),
      isError: all.some((read) => read.isError),
      refetch: retryFailed(all),
    };
  };
  return {
    /** The selected run: undefined until read, null for a topic with none. */
    run,
    /** Why no run is selected: none at all, none sealed, or an unknown id. */
    why: selected.data?.why,
    /** The read of the runs, which every part waits on. */
    read: selected,
    rows: part([results], results.data && resultRows(results.data)),
    review: part([reviewSets, judgments], run && reviewSets.data && judgments.data ? reviewProgress(run, reviewSets.data, judgments.data) : undefined),
  };
};

export type Extraction = ReturnType<typeof useExtraction>;
