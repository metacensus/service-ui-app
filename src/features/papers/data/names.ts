import { useCallback, useMemo } from "react";
import { usePaperName, type PaperRefPaper } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { paperOf } from "../model/names";
import { papersQuery } from "./queries";

/** `paper` and `name` stay the same functions until the topic's papers or a name change, so a memo may depend on them. */
export function useTopicPapers(topicId: string): {
  paper: (paperId: string) => PaperRefPaper;
  name: (paperId: string) => string;
} {
  const { data } = useQuery(papersQuery(topicId));
  const nameOf = usePaperName();
  const paper = useCallback((paperId: string) => paperOf(data ?? [], paperId), [data]);
  const name = useCallback((paperId: string) => nameOf(paper(paperId)), [nameOf, paper]);
  return useMemo(() => ({ paper, name }), [paper, name]);
}
