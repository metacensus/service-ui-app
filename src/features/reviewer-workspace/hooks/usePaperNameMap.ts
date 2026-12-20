"use client";

import { useMemo } from "react";
import { useTopicPapers } from "@/features/papers";

/** The names of `paperIds`, held by id; the map is the same one until a name changes, so what it feeds can be memoized. */
export function usePaperNameMap(topicId: string, paperIds: readonly string[]): ReadonlyMap<string, string> {
  const { name } = useTopicPapers(topicId);
  const names = paperIds.map(name);
  const key = names.join("\u0000");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` holds the names, which `name` and `paperIds` only carry.
  return useMemo(() => new Map(paperIds.map((id, i) => [id, names[i]])), [key]);
}
