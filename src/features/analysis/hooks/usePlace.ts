import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";
import { analysisSearch, parsePlace, patchedSearch, type AnalysisPlace } from "../model/place";

export type SetPlace = (patch: Partial<AnalysisPlace>) => Promise<void>;

/** The place in the address, and a setter that replaces the entry and keeps the scroll. */
export function usePlace(): readonly [AnalysisPlace, SetPlace] {
  const navigate = useNavigate();
  const place = parsePlace(analysisSearch(useSearch({ strict: false }) as Record<string, unknown>));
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
