import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { AnalysisFilter, AnalysisSelection, PaperFilter_Paper } from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused } from "@/features/extraction";
import { previewFilters } from "./papers";
import type { RunData } from "./model";
import { useDebounced } from "./useDebounced";

/** How long the selection holds still before the preview reads it again. */
const PREVIEW_DELAY = 300;

/** What the preview holds of the papers the selection keeps:
 *  - `papers`, the preview's once it has answered, and undefined where no filter needs a request or the first answer is yet to come;
 *  - `waiting`, when a request is needed and no answer has come;
 *  - `unavailable`, why there are no papers to show: the data set is unread, a filter holds a value the run refuses, or the read failed;
 *  - `busy`, while a new selection is read and `papers` are the answer to the last. */
export type PaperPreview = { papers: PaperFilter_Paper[] | undefined; waiting: boolean; unavailable: string | undefined; busy: boolean };

/** The papers a selection keeps, read through the preview as it is edited: the selection's filters, held 300 ms so a run
 *  of ticks is one request, and read again no more than once a minute for the same filters. The request stores nothing. */
export function usePaperPreview(topicId: string, data: RunData | undefined, selection: AnalysisSelection | undefined): PaperPreview {
  const filters = data ? previewFilters(data, selection) : undefined;
  const key = filters && JSON.stringify(filters);
  const held = useDebounced(key, PREVIEW_DELAY);
  const send = filters !== undefined && filters.length > 0 && held !== undefined && selection !== undefined;
  const query = useQuery({
    queryKey: ["workbench-paper-preview", topicId, selection?.runId, selection?.schemaVersion, held],
    queryFn: () => apiClient.unsigned.previewPaperFilter({ topicId, runId: selection!.runId, schemaVersion: selection!.schemaVersion, filters: JSON.parse(held!) as AnalysisFilter[] }),
    enabled: send,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: retryUnlessRefused,
    refetchOnWindowFocus: false,
  });
  const none = { papers: undefined, waiting: false, busy: false };
  if (!data) return { ...none, unavailable: "The data set's values could not be read." };
  if (filters === undefined) return { ...none, unavailable: "A filter holds a value its list does not offer; replace it to see the papers." };
  if (filters.length === 0) return { ...none, unavailable: undefined };
  if (query.isError) return { ...none, unavailable: "The papers could not be read just now." };
  return { papers: query.data?.papers, waiting: query.data === undefined, unavailable: undefined, busy: key !== held || query.isFetching };
}
