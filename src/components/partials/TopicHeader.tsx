"use client";

import { RecordMark } from "@/features/protection";
import { useTopicSigned } from "@/hooks/useTopics";
import { useRouterLink } from "@/lib/routerLink";
import { PageHeader } from "@metacensus/library-ui";

const TopicHeader = ({ topicId }: { topicId: string }) => {
  const { data: topic } = useTopicSigned(topicId);
  const link = useRouterLink();

  return (
    <PageHeader
      level={2}
      title={
        <>
          {topic?.content?.name}
          {topic && <RecordMark record={topic} contentType="metacensus.v1.Topic" signerId={topic.authorId} />}
        </>
      }
      breadcrumb={[{ label: "Topics", ...link("/topics") }]}
      description={topic?.content?.description}
    />
  );
};

export default TopicHeader;
