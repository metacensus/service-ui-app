import { useQueries, useQuery } from "@tanstack/react-query";
import type { Result, Run } from "@metacensus/library-api";
import { useTopicPapers } from "@/features/papers";
import { resultQuery, resultsQuery, runsQuery } from "@/features/extraction";

export type StudyData = {
  /** A paper's name, as every page of the topic reads it. */
  name: (paperId: string) => string;
  run: Run | undefined;
  results: ReadonlyMap<string, Result>;
};

/** What the list reads beside the spec: the papers' names, the run's frame,
 *  and the result of each paper the list names. */
export function useStudyData(topicId: string, runId: string | undefined, paperIds: readonly string[], schemaVersion: string | undefined): StudyData {
  const named = paperIds.length > 0;
  const { name } = useTopicPapers(topicId);
  const runs = useQuery({ ...runsQuery(topicId), enabled: named && runId !== undefined });
  const summaries = useQuery({ ...resultsQuery(topicId, runId ?? ""), enabled: named && runId !== undefined });
  const wanted = (summaries.data ?? []).filter(
    (summary) => paperIds.includes(summary.paperId) && summary.schemaVersion === schemaVersion,
  );
  const loaded = useQueries({ queries: wanted.map((summary) => resultQuery(topicId, runId ?? "", summary.id)) });

  return {
    name,
    run: runs.data?.find((run) => run.id === runId),
    results: new Map(loaded.flatMap((query) => (query.data ? [[query.data.paperId, query.data] as const] : []))),
  };
}
