import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";
import { analysisSearch, parsePlace, patchedSearch, type AnalysisPlace } from "../model/place";

/** The place in the address, and a setter that replaces the entry and keeps the scroll. A patch applies to the address as it stands, so two in one event compose. */
export function usePlace(): readonly [AnalysisPlace, (patch: Partial<AnalysisPlace>) => Promise<void>] {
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
