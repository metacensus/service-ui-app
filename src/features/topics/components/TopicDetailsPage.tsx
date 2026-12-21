import { formatDate } from "@/lib/date";
import { AskToJoin } from "@/features/members";
import { questionOf } from "@/features/topic-dashboard";
import { useRouterLink } from "@/lib/routerLink";
import { useProps } from "@/hooks/useProps";
import { useMembers, useTopicSigned } from "@/hooks/useTopics";
import { DescriptionList, ErrorState, LoadingState, SignedRecordMark } from "@metacensus/library-ui";
import type { TopicSigned } from "@metacensus/library-api";
import type { Prop } from "../../../../types/Prop";

export function TopicDetailsPage({ topicId }: { topicId: string }) {
  const topic = useTopicSigned(topicId);
  const members = useMembers(topicId);
  const props = useProps(topicId);

  if (topic.isPending) return <LoadingState label="Loading the topic" />;
  if (topic.isError)
    return <ErrorState onRetry={() => void topic.refetch()}>We couldn't load this topic.</ErrorState>;

  return (
    <div className="mt-6 flex flex-col gap-8">
      <AskToJoin topicId={topicId} />
      <TopicDetails
        topic={topic.data}
        question={(props.data && questionOf(props.data)) ?? undefined}
        memberCount={members.data?.length}
        membersFailed={members.isError}
      />
    </div>
  );
}

export function TopicDetails({
  topic,
  question,
  memberCount,
  membersFailed,
}: {
  topic: TopicSigned;
  question?: Prop;
  memberCount?: number;
  membersFailed?: boolean;
}) {
  const contributors = useRouterLink()(`/topics/${topic.id}/topic-contributors`);
  return (
    <DescriptionList
      items={[
        {
          label: "Name",
          value: (
            <>
              {topic.content?.name}
              <SignedRecordMark record={topic} readAs="metacensus.v1.Topic" className="ms-1.5" />
            </>
          ),
        },
        { label: "Description", value: topic.content?.description },
        ...(question
          ? [
              {
                label: "Question",
                value: (
                  <>
                    {question.content.description}
                    <SignedRecordMark record={question} readAs="metacensus.v1.Prop" className="ms-1.5" />
                  </>
                ),
              },
            ]
          : []),
        {
          label: "Created",
          value: topic.recorded ? formatDate(topic.recorded) : "—",
        },
        {
          label: "Members",
          value:
            membersFailed ? (
              "We couldn't load the members."
            ) : memberCount === undefined ? (
              "—"
            ) : (
              <a {...contributors.linkProps} href={contributors.href}>
                {memberCount}, see Contributors
              </a>
            ),
        },
      ]}
    />
  );
}
