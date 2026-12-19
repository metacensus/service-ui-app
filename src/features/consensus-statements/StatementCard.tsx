import { RecordMark } from "@/features/protection";
import { VoteMeters } from "@/features/topic-dashboard";
import { formatDate } from "@/lib/date";
import { findVoteForUser } from "@/lib/entityId";
import type { VoteSigned } from "@metacensus/library-api";
import { Button, Card, Chip, ErrorState, LoadingState } from "@metacensus/library-ui";
import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import type { Prop } from "../../../types/Prop";
import { positionOf, votesOfProp } from "./positions";
import { VoteDialog } from "./VoteDialog";
import { VotesDrawer } from "./VotesDrawer";

type StatementCardViewProps = {
  statement: Prop;
  /** The proposer's name; `undefined` while users load. */
  author?: string;
  votes: readonly VoteSigned[] | undefined;
  status: "pending" | "error" | "success";
  error?: string;
  onRetry: () => void;
  mine: VoteSigned | undefined;
  onVote: () => void;
  onViewVotes: () => void;
};

export function StatementCardView({
  statement,
  author,
  votes,
  status,
  error,
  onRetry,
  mine,
  onVote,
  onViewVotes,
}: StatementCardViewProps) {
  const own = mine?.content && positionOf(mine.content.position);
  return (
    <Card
      level={2}
      title={statement.content.description}
      meta={
        statement.recorded && (
          <>
            {`Proposed ${formatDate(statement.recorded)}${author ? ` by ${author}` : ""}`}
            <RecordMark record={statement} contentType="metacensus.v1.Prop" signerId={statement.authorId} />
          </>
        )
      }
      tags={own && <Chip family={own.chip}>Your vote: {own.label}</Chip>}
      actions={
        <>
          <Button variant="secondary" onClick={onVote}>
            {mine ? "Change your vote" : "Vote"}
          </Button>
          <Button variant="text" disabled={!votes?.length} onClick={onViewVotes}>
            View votes
          </Button>
        </>
      }
    >
      {status === "pending" ? (
        <LoadingState label="Loading votes" lines={1} />
      ) : status === "error" ? (
        <ErrorState onRetry={onRetry}>
          Could not load the votes: {error}
        </ErrorState>
      ) : (
        <VoteMeters votes={votes ?? []} />
      )}
    </Card>
  );
}

type StatementCardProps = {
  topicId: string;
  statement: Prop;
  author?: string;
  /** The topic's votes, from the page's one read. */
  votes: Pick<UseQueryResult<readonly VoteSigned[]>, "data" | "status" | "error" | "refetch">;
  userId: string | undefined;
};

export function StatementCard({ topicId, statement, author, votes: topicVotes, userId }: StatementCardProps) {
  const votes = {
    ...topicVotes,
    data: topicVotes.data && votesOfProp(topicVotes.data, statement.id),
  };
  const [voting, setVoting] = useState(false);
  const [viewing, setViewing] = useState(false);
  const mine = findVoteForUser(votes.data, userId);

  return (
    <>
      <StatementCardView
        statement={statement}
        author={author}
        votes={votes.data}
        status={votes.status}
        error={votes.error?.message}
        onRetry={() => void votes.refetch()}
        mine={mine}
        onVote={() => setVoting(true)}
        onViewVotes={() => setViewing(true)}
      />
      <VoteDialog
        open={voting}
        onClose={() => setVoting(false)}
        topicId={topicId}
        statement={statement}
        userId={userId}
        mine={mine}
      />
      <VotesDrawer
        open={viewing}
        onClose={() => setViewing(false)}
        statement={statement}
        votes={votes.data ?? []}
      />
    </>
  );
}
