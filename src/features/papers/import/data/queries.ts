import { apiClient } from "@/lib/apiClient";
import type { Hit, Publication } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

export type HitRow = Hit & { publication: Publication };

/** `count` is the hits PubMed answered, which the cap is read against; `rows` are the ones that name a publication. */
export type Hits = { rows: HitRow[]; count: number; searched?: string };

export const hitsQuery = (topicId: string, term: string) =>
  queryOptions({
    queryKey: ["hits", topicId, term],
    queryFn: async (): Promise<Hits> => {
      const { items, searched } = await apiClient.unsigned.listHits({ topicId, term });
      return {
        rows: items.filter((hit): hit is HitRow => hit.publication !== undefined),
        count: items.length,
        searched,
      };
    },
    enabled: term !== "",
    staleTime: Infinity,
  });
