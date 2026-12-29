import { useEffect, useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Analysis } from "@metacensus/library-api";
import { analysisQuery, isRunning } from "../run/queries";
import { analysesQuery } from "../entry/queries";

/** The id the Draft tab selects: the spec's latest revision, not yet run. */
export const DRAFT = "draft";

/** The exploration's analyses, oldest first, which one the canvas shows, and which are ticked to compare. */
export type ShelfState = {
  analyses: readonly Analysis[];
  /** The analysis in view; undefined while the draft is, or before any. */
  selected: Analysis | undefined;
  /** Whether the Draft tab is in view. */
  draft: boolean;
  /** Brings an analysis into view, or with `DRAFT`, the draft, closing any comparison. */
  select: (id: string) => void;
  /** Puts a just-started analysis on the shelf; it comes into view once it ends. */
  add: (analysis: Analysis) => void;
  /** How many results are compared at once. */
  most: number;
  /** The ids ticked to compare, in the order they were ticked, the first `most` of them. */
  ticked: readonly string[];
  /** Ticks these ids; with fewer than two, closes any comparison. */
  setTicked: (ids: readonly string[]) => void;
  /** The ticked analyses, oldest first, while two or more are compared. */
  comparing: readonly Analysis[] | undefined;
  /** Compares the ticked analyses, or with false, closes the comparison. */
  compare: (on: boolean) => void;
};

/** Which analysis is in view: the one chosen, else the latest that has ended, else the latest. */
export const inView = (analyses: readonly Analysis[], chosen: string | undefined) =>
  analyses.find((a) => a.id === chosen) ?? analyses.filter((a) => !isRunning(a)).at(-1) ?? analyses.at(-1);

/** The shelf's state, `onAdded` told of each analysis put on it: `ListAnalyses` filtered to the spec, each running one
 *  polled through `GetAnalysis` until it ends, and at most `most` ticked. */
export function useShelf(topicId: string, analysisSpecId: string | undefined, most: number, onAdded?: (analysis: Analysis) => void): ShelfState {
  const queryClient = useQueryClient();
  const list = useQuery(analysesQuery(topicId));
  const listed = (list.data ?? []).filter((a) => analysisSpecId !== undefined && a.analysisSpecId === analysisSpecId);
  const polled = useQueries({
    queries: listed.filter(isRunning).map((a) => ({ ...analysisQuery(topicId, a.id), initialData: a })),
  });
  const fresh = new Map(polled.flatMap((q) => (q.data ? [[q.data.id, q.data] as const] : [])));
  const analyses = listed.map((a) => fresh.get(a.id) ?? a);

  // An analysis that has ended goes back into the topic's list, which other readers share.
  const ended = polled.flatMap((q) => (q.data && !isRunning(q.data) ? [q.data] : []));
  const endedIds = ended.map((a) => a.id).join(" ");
  useEffect(() => {
    if (ended.length === 0) return;
    const by = new Map(ended.map((a) => [a.id, a]));
    queryClient.setQueryData(analysesQuery(topicId).queryKey, (old) => old?.map((a) => by.get(a.id) ?? a));
  }, [endedIds]);

  const [chosen, setChosen] = useState<string>();
  const [pending, setPending] = useState<string>();
  const pendingEnded = pending !== undefined && analyses.some((a) => a.id === pending && !isRunning(a));
  useEffect(() => {
    if (!pendingEnded) return;
    setChosen(pending);
    setPending(undefined);
  }, [pendingEnded, pending]);

  const [allTicked, setTicked] = useState<readonly string[]>([]);
  const ticked = allTicked.slice(0, most);
  const [comparing, setComparing] = useState(false);
  const compared = analyses.filter((a) => ticked.includes(a.id));

  return {
    analyses,
    selected: chosen === DRAFT ? undefined : inView(analyses, chosen),
    draft: chosen === DRAFT,
    select: (id) => {
      setChosen(id);
      setComparing(false);
    },
    most,
    ticked,
    setTicked: (ids) => {
      setTicked(ids);
      if (ids.length < 2) setComparing(false);
    },
    comparing: comparing && compared.length >= 2 ? compared : undefined,
    compare: setComparing,
    add: (analysis) => {
      onAdded?.(analysis);
      queryClient.setQueryData(analysesQuery(topicId).queryKey, (old) => [...(old ?? []), analysis]);
      setPending(analysis.id);
      // The one in view stays until the new one ends; the draft just run is no longer one.
      setChosen((current) => (current === DRAFT ? undefined : current) ?? inView(analyses, undefined)?.id);
    },
  };
}
