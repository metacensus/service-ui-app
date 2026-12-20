import { usePaperName, type PaperRefPaper } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { paperOf } from "../model/names";
import { papersQuery } from "./papers";

export function useTopicPapers(topicId: string): {
  paper: (paperId: string) => PaperRefPaper;
  name: (paperId: string) => string;
} {
  const { data } = useQuery(papersQuery(topicId));
  const nameOf = usePaperName();
  const paper = (paperId: string) => paperOf(data ?? [], paperId);
  return { paper, name: (paperId) => nameOf(paper(paperId)) };
}
