import { useQueries, useQuery } from "@tanstack/react-query";
import type { Result, Run } from "@metacensus/library-api";
import type { RunTerms } from "@metacensus/library-ui";
import { resultQuery, resultsQuery, runsQuery, useRunTerms } from "@/features/extraction";

export type StudyData = {
  run: Run | undefined;
  results: ReadonlyMap<string, Result>;
  terms: RunTerms;
  /** The run's vocabularies are not read yet; no result is offered until they are. */
  termsPending: boolean;
};

const NONE: ReadonlyMap<string, Result> = new Map();

/** What the list reads beside the spec: the run's frame and the result of each paper the list names, the results offered once the run's terms are read. */
export function useStudyData(topicId: string, runId: string | undefined, paperIds: readonly string[], schemaVersion: string | undefined): StudyData {
  const named = paperIds.length > 0;
  const runs = useQuery({ ...runsQuery(topicId), enabled: named && runId !== undefined });
  const summaries = useQuery({ ...resultsQuery(topicId, runId ?? ""), enabled: named && runId !== undefined });
  const wanted = (summaries.data ?? []).filter(
    (summary) => paperIds.includes(summary.paperId) && summary.schemaVersion === schemaVersion,
  );
  const loaded = useQueries({ queries: wanted.map((summary) => resultQuery(topicId, runId ?? "", summary.id)) });

  const run = runs.data?.find((r) => r.id === runId);
  const { terms, isPending } = useRunTerms(topicId, named ? run : undefined);

  return {
    run,
    terms,
    termsPending: isPending,
    results: isPending ? NONE : new Map(loaded.flatMap((query) => (query.data ? [[query.data.paperId, query.data] as const] : []))),
  };
}
