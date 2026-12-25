import { queryOptions } from "@tanstack/react-query";
import type { Run, Vocabulary } from "@metacensus/library-api";
import { runTerms, type RunTerms } from "@metacensus/library-ui";
import { apiClient } from "@/lib/apiClient";

/** A run's vocabularies, read once per run and shared by every page of the Workbench. */
export const vocabulariesQuery = (topicId: string, runId: string) =>
  queryOptions({
    queryKey: ["workbench-vocabularies", topicId, runId],
    queryFn: () => apiClient.unsigned.listVocabularies({ topicId, runId }),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });

/** The one translation of a run's terms: its entries through its vocabularies, left out while they are unread. */
export const termsOf = (run: Run | undefined, vocabularies: readonly Vocabulary[] | undefined): RunTerms =>
  runTerms({ vocabularies, engineVersion: run?.engine?.version });
