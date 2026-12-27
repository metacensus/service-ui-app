import type { ReactNode } from "react";
import { ApiError } from "@metacensus/library-api";
import { Button, EmptyState, PaperNames } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { PushRecentlyViewedTopic } from "@/app/(authenticated)/topics/[topicId]/PushRecentlyViewedTopic";
import TopicFlowNav from "@/components/partials/topics/TopicFlowNav";
import { JoinBand } from "@/features/members";
import { papersQuery, publicationsOf } from "@/features/papers";
import { useTopic } from "@/hooks/useTopics";
import { useRouterLink } from "@/lib/routerLink";
import TopicHeader from "./TopicHeader";

const TopicLayout = ({ topicId, children }: { topicId: string; children: ReactNode }) => {
  const { data, error } = useTopic(topicId);
  const link = useRouterLink();
  const notFound = error instanceof ApiError && error.status === 404;
  const { data: publications } = useQuery({ ...papersQuery(topicId), select: publicationsOf, enabled: !notFound });

  if (notFound) {
    const topics = link("/topics");
    return (
      // The page's h1 takes the empty state's title, so the page names itself.
      <EmptyState
        title={<span role="heading" aria-level={1}>Topic not found</span>}
        action={
          <Button variant="primary" href={topics.href} {...topics.linkProps}>
            Back to Topics
          </Button>
        }
      >
        This topic doesn&apos;t exist, or was removed.
      </EmptyState>
    );
  }

  return (
    <PaperNames papers={publications ?? []}>
      <TopicHeader topicId={topicId} />
      <TopicFlowNav topicId={topicId} />
      <JoinBand topicId={topicId} />
      {data && <PushRecentlyViewedTopic topicId={topicId} />}
      {children}
    </PaperNames>
  );
};

export default TopicLayout;
