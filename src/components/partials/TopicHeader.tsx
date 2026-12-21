"use client";

import { useTopicSigned } from "@/hooks/useTopics";
import { useRouterLink } from "@/lib/routerLink";
import { PageHeader, SignedRecordMark } from "@metacensus/library-ui";

const TopicHeader = ({ topicId }: { topicId: string }) => {
  const { data: topic } = useTopicSigned(topicId);
  const link = useRouterLink();

  return (
    <PageHeader
      level={2}
      title={
        <>
          {topic?.content?.name}
          {topic && <SignedRecordMark record={topic} readAs="metacensus.v1.Topic" className="ms-1.5" />}
        </>
      }
      breadcrumb={[{ label: "Topics", ...link("/topics") }]}
      description={topic?.content?.description}
    />
  );
};

export default TopicHeader;
