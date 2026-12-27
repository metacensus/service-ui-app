import type { ReactNode } from "react";
import { Button, PaperRef } from "@metacensus/library-ui";
import { useRouterLink } from "@/lib/routerLink";
import { useTopicPapers } from "../data/names";

export const paperPath = (topicId: string, paperId: string) => `/topics/${topicId}/topic-papers/${paperId}`;

export const papersPath = (topicId: string) => `/topics/${topicId}/topic-papers`;

/** The paper's page with its screening in the queue of papers waiting on the member, which steps on after each. */
export const queueSearch = { screen: "queue" } as const;

export function PaperLink({ topicId, paperId, href }: { topicId: string; paperId: string; href?: string }): ReactNode {
  const link = useRouterLink();
  const { paper } = useTopicPapers(topicId);
  const to = link(href ?? paperPath(topicId, paperId));
  return <PaperRef paper={paper(paperId)} href={to.href} linkProps={to.linkProps} />;
}

/** The paper's Screen action: its page, in the queue when `queue`. */
export function ScreenLink({
  topicId,
  paperId,
  label,
  variant,
  queue,
  children,
}: {
  topicId: string;
  paperId: string;
  label?: string;
  variant?: "primary" | "secondary" | "text";
  queue?: boolean;
  children: ReactNode;
}): ReactNode {
  const link = useRouterLink();
  const to = link(paperPath(topicId, paperId), queue ? queueSearch : undefined);
  return (
    <Button variant={variant ?? "text"} href={to.href} {...to.linkProps} aria-label={label}>
      {children}
    </Button>
  );
}
