import { apiClient } from "@/lib/apiClient";
import type { Paper, Publication } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import type { Entries } from "../model/identifiers";
import { SCREENINGS } from "../model/screening";
import { resolveAll } from "./resolve";

export type PaperRow = Paper & { publication: Publication };

export const papersQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["papers", topicId],
    queryFn: async (): Promise<PaperRow[]> =>
      (await apiClient.unsigned.listPapers({ topicId })).filter(
        (paper): paper is PaperRow => paper.publication !== undefined,
      ),
  });

/** Prefix of every screening read of a topic, so one invalidation refreshes them all. */
export const screeningKey = (topicId: string) => ["screening", topicId] as const;

export const screeningQuery = (topicId: string) =>
  queryOptions({
    queryKey: [...screeningKey(topicId), "topic"],
    queryFn: async () =>
      (await Promise.all(SCREENINGS.map(({ type }) => apiClient.listPropsSigned({ topicId, type })))).flat(),
  });

/**
 * One paper's props. The server stores a prop's subject unchecked, so what the
 * filter answers is held to the paper again.
 */
export const paperScreeningQuery = (topicId: string, paperId: string) =>
  queryOptions({
    queryKey: [...screeningKey(topicId), "paper", paperId],
    queryFn: async () =>
      (await apiClient.listPropsSigned({ topicId, paperId })).filter((prop) => prop.content?.subject?.paperId === paperId),
  });

/** Prefix of every list lookup, so a new lookup can drop the earlier answers, failures included. */
export const resolvedKey = ["resolved"] as const;

// The latest list run, ended or not. A cancelled run finishes the entry it has in flight, and
// the next run waits for that, so no entry is requested twice at once.
let latestRun: Promise<unknown> = Promise.resolve();

/** The entries of a list resolved; they stay as read until the dialog's list changes. */
export const resolvedQuery = (parsed: Entries, report: (done: number) => void) =>
  queryOptions({
    queryKey: [...resolvedKey, parsed.entries],
    queryFn: ({ signal }) => {
      const run = latestRun.then(() => resolveAll(parsed, report, undefined, signal));
      latestRun = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    staleTime: Infinity,
    retry: false,
  });
