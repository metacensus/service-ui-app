import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { writeAnalysisList } from "@/components/partials/topics/topicFlow";
import { analysisSearch, parsePlace, patchedSearch, type AnalysisPlace } from "../model/place";

export type SetPlace = (patch: Partial<AnalysisPlace>) => Promise<void>;

/** The place in the address, and a setter that replaces the entry and keeps the scroll. */
export function usePlace(): readonly [AnalysisPlace, SetPlace] {
  const navigate = useNavigate();
  const search = analysisSearch(useSearch({ strict: false }) as Record<string, unknown>);
  const place = parsePlace(search);
  const { topicId } = useParams({ strict: false }) as { topicId?: string };
  // The list's address is kept for the topic, so the stage bar reopens it.
  const kept = JSON.stringify(search);
  useEffect(() => {
    if (topicId) writeAnalysisList(topicId, JSON.parse(kept));
  }, [topicId, kept]);
  const setPlace = useCallback(
    (patch: Partial<AnalysisPlace>) =>
      navigate({
        to: ".",
        replace: true,
        resetScroll: false,
        search: (prev: Record<string, unknown>) => patchedSearch(prev, patch),
      } as never),
    [navigate],
  );
  return [place, setPlace];
}
