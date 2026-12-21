import { judgmentsQuery, resultsQuery, reviewSetsQuery, runsQuery } from "@/features/extraction";
import { useQueries, useQuery } from "@tanstack/react-query";
import { extractionSummary, latestRun } from "../model";

/** The topic's latest run through the Client: its papers' outcomes, result summaries, review sets and judgments. */
export const useExtraction = (topicId: string) => {
  const run = useQuery({ ...runsQuery(topicId), select: latestRun });
  const runId = run.data?.id ?? "";
  const enabled = runId !== "";
  const [results, reviewSets, judgments] = useQueries({
    queries: [
      { ...resultsQuery(topicId, runId), enabled },
      { ...reviewSetsQuery(topicId, runId), enabled },
      { ...judgmentsQuery(topicId, runId), enabled },
    ],
  });
  const reads = [results, reviewSets, judgments];
  const hasRun = run.isSuccess && run.data !== null;
  const summary =
    run.data && results.data && reviewSets.data && judgments.data
      ? extractionSummary(run.data, results.data, reviewSets.data, judgments.data)
      : null;
  return {
    /** The latest run: undefined until read, null for a topic with none. */
    run: run.data,
    runId: run.data?.id ?? null,
    hasRun,
    summary,
    isPending: run.isPending || (enabled && reads.some((read) => read.isPending)),
    isError: run.isError || reads.some((read) => read.isError),
    refetch: async () => {
      await Promise.all([run, ...(enabled ? reads : [])].map((read) => read.refetch()));
    },
  };
};

export type Extraction = ReturnType<typeof useExtraction>;
