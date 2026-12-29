import { apiClient } from "@/lib/apiClient";
import type { Hit, Publication } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

export type HitRow = Hit & { publication: Publication };

export type Hits = { rows: HitRow[]; searched?: string };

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
