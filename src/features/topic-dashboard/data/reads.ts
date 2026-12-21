import { judgmentsQuery, resultsQuery, reviewSetsQuery, runsQuery } from "@/features/extraction";
import { latestRecorded } from "@metacensus/library-ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { resultRows, reviewProgress } from "../model";
import { retryFailed, type Read } from "./read";

/** One part of what the dashboard shows of the run, with the reads it waits on and nothing more. */
export type Part<T> = Read & { data: T | undefined };

/**
 * The topic's latest run, and the parts shown of it: its papers' outcomes from the run itself, its result rows, and its
 * review progress. Each part waits on, and fails with, only its own reads and the run's.
 */
export const useExtraction = (topicId: string) => {
  const runs = useQuery({ ...runsQuery(topicId), select: latestRecorded });
  const run = runs.data;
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
    const all = [runs, ...reads];
    return {
      data,
      // A topic with no run has nothing to wait on.
      isPending: run !== null && all.some((read) => read.isPending),
      isError: all.some((read) => read.isError),
      refetch: retryFailed(all),
    };
  };
  return {
    /** The latest run: undefined until read, null for a topic with none. */
    run,
    /** The read of the runs, which every part waits on. */
    read: runs,
    rows: part([results], results.data && resultRows(results.data)),
    review: part([reviewSets, judgments], run && reviewSets.data && judgments.data ? reviewProgress(run, reviewSets.data, judgments.data) : undefined),
  };
};

export type Extraction = ReturnType<typeof useExtraction>;
