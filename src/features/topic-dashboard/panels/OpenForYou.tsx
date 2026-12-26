import { AskToJoin, isMember, useTopicMembers } from "@/features/members";
import { papersQuery, screeningQuery } from "@/features/papers";
import { useSelf } from "@/hooks/useGetUserId";
import { topicVotesQuery, useProps } from "@/hooks/useProps";
import { useRouterLink } from "@/lib/routerLink";
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { OpenLine } from "../components/OpenLine";
import { retryFailed, type Read } from "../data/read";
import { useExtraction } from "../data/reads";
import { unreadLines } from "../data/unread";
import { LINE_NAMES, LINE_NEEDS, openLines, type LineKey, type OpenRecords } from "../model/open";

/** What waits on the reader in this topic, each count leading to the page where it is done. Each line waits on, and fails with, only the reads it is built from. */
const OpenForYou = ({ topicId }: { topicId: string }) => {
  const link = useRouterLink();
  const self = useSelf();
  const userId = self.data?.id;
  const members = useTopicMembers(topicId);
  const props = useProps(topicId);
  const papers = useQuery(papersQuery(topicId));
  const screening = useQuery(screeningQuery(topicId));
  const myVotes = useQuery({
    ...topicVotesQuery(topicId, userId),
    enabled: userId !== undefined,
  });
  const extraction = useExtraction(topicId);

  const title = "Open for you";
  const reads: Record<keyof OpenRecords, Read> = { props, myVotes, papers, screening, review: extraction.review };
  // A topic with no run has nothing to review: its review is settled, with no progress.
  const records: Partial<OpenRecords> = {
    props: props.data,
    myVotes: myVotes.data,
    papers: papers.data,
    screening: screening.data,
    review: extraction.run === null ? null : extraction.review.data,
  };
  if (self.isError || members.isError)
    return (
      <Card title={title} level={2}>
        <ErrorState onRetry={retryFailed([self, members])}>
          Could not load what is open for you.
        </ErrorState>
      </Card>
    );
  if (self.isPending || members.isPending)
    return (
      <Card title={title} level={2}>
        <LoadingState label="Loading what is open for you" />
      </Card>
    );

  if (userId === undefined || !isMember(members.data ?? [], userId))
    return (
      <Card title={title} level={2}>
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            Only the topic&apos;s members vote on its statements and papers.
          </p>
          <AskToJoin topicId={topicId} />
        </div>
      </Card>
    );

  const { lost, arriving, retry } = unreadLines(Object.keys(LINE_NEEDS) as LineKey[], records, reads);
  const lines = openLines(topicId, records);
  return (
    <Card title={title} level={2}>
      <div className="flex flex-col gap-3">
        {lines.length > 0 && (
          <ul className="flex flex-col gap-3">
            {lines.map((line) => (
              <OpenLine key={line.key} topicId={topicId} line={line} link={link} />
            ))}
          </ul>
        )}
        {lost.map((key) => (
          <ErrorState key={key} onRetry={retry([key])}>
            Could not load {LINE_NAMES[key]}.
          </ErrorState>
        ))}
        {arriving && <LoadingState label="Loading what is open for you" />}
        {lines.length === 0 && lost.length === 0 && !arriving && (
          <EmptyState title="Nothing waits on you.">
            New proposals and review items appear here as they are made.
          </EmptyState>
        )}
      </div>
    </Card>
  );
};

export default OpenForYou;
