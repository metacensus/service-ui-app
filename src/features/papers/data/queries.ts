import { apiClient } from "@/lib/apiClient";
import type { Paper, Publication } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import { SCREENINGS } from "../model/screening";

export type PaperRow = Paper & { publication: Publication };

/** A topic's papers, each answered with its publication; the contract leaves it optional. */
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
