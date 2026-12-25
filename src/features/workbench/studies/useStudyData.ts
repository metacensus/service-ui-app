import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { Result, Run } from "@metacensus/library-api";
import type { RunTerms } from "@metacensus/library-ui";
import { resultQuery, resultsQuery, runsQuery } from "@/features/extraction";
import { termsOf, vocabulariesQuery } from "../terms";

export type StudyData = {
  run: Run | undefined;
  results: ReadonlyMap<string, Result>;
  terms: RunTerms;
};

/** What the list reads beside the spec: the run's frame and the result of each paper the list names. */
export function useStudyData(topicId: string, runId: string | undefined, paperIds: readonly string[], schemaVersion: string | undefined): StudyData {
  const named = paperIds.length > 0;
  const runs = useQuery({ ...runsQuery(topicId), enabled: named && runId !== undefined });
  const summaries = useQuery({ ...resultsQuery(topicId, runId ?? ""), enabled: named && runId !== undefined });
  const wanted = (summaries.data ?? []).filter(
    (summary) => paperIds.includes(summary.paperId) && summary.schemaVersion === schemaVersion,
  );
  const loaded = useQueries({ queries: wanted.map((summary) => resultQuery(topicId, runId ?? "", summary.id)) });

  const run = runs.data?.find((r) => r.id === runId);
  const vocabularies = useQuery({ ...vocabulariesQuery(topicId, runId ?? ""), enabled: named && runId !== undefined });
  const terms = useMemo(() => termsOf(run, vocabularies.data), [run, vocabularies.data]);

  return {
    run,
    terms,
    results: new Map(loaded.flatMap((query) => (query.data ? [[query.data.paperId, query.data] as const] : []))),
  };
}
