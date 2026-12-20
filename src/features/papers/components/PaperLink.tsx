import type { ReactNode } from "react";
import { PaperRef } from "@metacensus/library-ui";
import { useRouterLink } from "@/lib/routerLink";
import { useTopicPapers } from "../data/names";

export const paperPath = (topicId: string, paperId: string) => `/topics/${topicId}/topic-papers/${paperId}`;

export function PaperLink({ topicId, paperId, href }: { topicId: string; paperId: string; href?: string }): ReactNode {
  const link = useRouterLink();
  const { paper } = useTopicPapers(topicId);
  const to = link(href ?? paperPath(topicId, paperId));
  return <PaperRef paper={paper(paperId)} href={to.href} linkProps={to.linkProps} />;
}
