import { runResultsQuery } from "./queries";
import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AnalysisSelection } from "@metacensus/library-api";
import { runsQuery, useRunTerms } from "@/features/extraction";
import { dataOf } from "./model";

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
