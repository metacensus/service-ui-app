import { apiClient } from "@/lib/apiClient";
import type { Hit, Publication } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

/** A hit with the publication it found; the contract leaves it optional. */
export type HitRow = Hit & { publication: Publication };

/** What a search found: its hits with a publication, and when PubMed was searched, when the answer says. */
export type Hits = { rows: HitRow[]; searched?: string };

/** What PubMed finds for a term, each hit marked with the topic's paper when it holds one. */
export const hitsQuery = (topicId: string, term: string) =>
  queryOptions({
    queryKey: ["hits", topicId, term],
    queryFn: async (): Promise<Hits> => {
      const { items, searched } = await apiClient.unsigned.listHits({ topicId, term });
      return {
        rows: items.filter((hit): hit is HitRow => hit.publication !== undefined),
        searched,
      };
    },
    enabled: term !== "",
    staleTime: Infinity,
  });
