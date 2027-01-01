import { useQueries, useQuery } from "@tanstack/react-query";
import { pickerRuns, resultsQuery, runsQuery } from "@/features/extraction";
import { dataSetOf } from "./model";

/** The topic's runs as data sets, in the run picker's order. A run's rows wait
 *  on its results, and are left out if they fail. */
export function useDataSets(topicId: string) {
  const runs = useQuery(runsQuery(topicId));
  const { named, earlier } = pickerRuns(runs.data ?? []);
  const ordered = [...named, ...earlier];
  const results = useQueries({ queries: ordered.map((run) => resultsQuery(topicId, run.id)) });
  return {
    dataSets: ordered.map((run, i) => dataSetOf(run, results[i]?.data)),
    isPending: runs.isPending,
    isFetching: runs.isFetching,
    error: runs.error,
    refetch: () => void runs.refetch(),
  };
}
