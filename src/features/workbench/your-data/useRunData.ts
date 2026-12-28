import { useMemo } from "react";
import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { AnalysisSelection } from "@metacensus/library-api";
import { resultQuery, resultsQuery, retryUnlessRefused, runsQuery, useRunTerms, vocabulariesQuery } from "@/features/extraction";
import { dataOf, readRunResults } from "./model";

/** A stored result never changes, and the key names the run and its schema version; the results are read through the shared queries. */
const runResultsQuery = (queryClient: QueryClient, topicId: string, runId: string, schemaVersion: string) =>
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

/** The fields, values and rows of the run a selection reads: its fields from
 *  the topic's cached runs, its values and rows from the run's results. `data`
 *  stays unset until the run's terms are read. */
export function useRunData(topicId: string, selection: AnalysisSelection | undefined) {
  const queryClient = useQueryClient();
  const runs = useQuery(runsQuery(topicId));
  const run = runs.data?.find((r) => r.id === selection?.runId);
  const schemaVersion = selection?.schemaVersion ?? "";
  const reads = useQuery({
    ...runResultsQuery(queryClient, topicId, run?.id ?? "", schemaVersion),
    enabled: run !== undefined && schemaVersion !== "",
  });
  const { terms, isPending } = useRunTerms(topicId, run);
  const data = useMemo(
    () => (run && reads.data && !isPending ? dataOf(run, schemaVersion, reads.data.vocabularies, reads.data.results, terms) : undefined),
    [run, schemaVersion, reads.data, terms, isPending],
  );
  /** The selection names a run the topic does not hold, or no schema version. */
  const unreadable = runs.isSuccess && (run === undefined || schemaVersion === "");
  return { data, error: reads.error ?? runs.error, unreadable };
}
