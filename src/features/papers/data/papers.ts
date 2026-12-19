// Every unsigned call this feature makes is here, so library-api#242's move of
// them to `client.unsigned` changes one place.
import { apiClient } from "@/lib/apiClient";
import type { PaperRecord, Publication, PublicationCreateRequest } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

export type PaperRow = PaperRecord & { publication: Publication };

/** A topic's papers, each answered with its publication; a removed paper names none. */
export const papersQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["papers", topicId],
    queryFn: async (): Promise<PaperRow[]> =>
      (await apiClient.listPapers({ topicId })).filter(
        (paper): paper is PaperRow => paper.publication !== undefined,
      ),
  });

/** The publication an identifier resolves to, stored on first lookup. */
export const lookUpPublication = (request: PublicationCreateRequest) =>
  apiClient.unsigned.createPublication(request);

/** The prompts adding a paper asks: its own and its PDF's when a PDF goes with it, and only the PDF's once the paper is in. */
export const paperAsks = (withPdf: boolean, added: boolean) => (withPdf && !added ? ["the paper", "its PDF"] : undefined);

export const addPaper = (topicId: string, publicationId: string) =>
  apiClient.createPaper({ topicId, content: { topicId, publicationId } });
