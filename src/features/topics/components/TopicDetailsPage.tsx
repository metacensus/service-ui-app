import { formatDate } from "@/lib/date";
import { AskToJoin } from "@/features/members";
import { RecordMark } from "@/features/protection";
import { useRouterLink } from "@/lib/routerLink";
import { useProps } from "@/hooks/useProps";
import { useMembers, useTopic } from "@/hooks/useTopics";
import { DescriptionList, ErrorState, LoadingState } from "@metacensus/library-ui";
import type { TopicRecord } from "@metacensus/library-api";
import type { Prop } from "../../../../types/Prop";
import { topicQuestion } from "../data/topicQuestion";

export function TopicDetailsPage({ topicId }: { topicId: string }) {
  const topic = useTopic(topicId);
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
        question={props.data && topicQuestion(props.data)}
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
  topic: TopicRecord;
  question?: Prop;
  memberCount?: number;
  membersFailed?: boolean;
}) {
  const contributors = useRouterLink()(`/topics/${topic.id}/topic-contributors`);
  return (
    <DescriptionList
      items={[
        { label: "Name", value: topic.name },
        { label: "Description", value: topic.description },
        ...(question
          ? [
              {
                label: "Question",
                value: (
                  <>
                    {question.content.description}
                    <RecordMark record={question} contentType="metacensus.v1.Prop" signerId={question.authorId} />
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
