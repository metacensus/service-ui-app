import { apiClient } from "@/lib/apiClient";
import type { Paper, Publication, PublicationCreateRequest } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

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

/** The publication an identifier resolves to, stored on first lookup. */
export const lookUpPublication = (request: PublicationCreateRequest) =>
  apiClient.unsigned.createPublication(request);

export const addPaper = (topicId: string, publicationId: string) =>
  apiClient.unsigned.createPaper({ topicId, publicationId });
