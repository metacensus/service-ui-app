import { VoteMeters } from "@/features/topic-dashboard";
import { formatDate } from "@/lib/date";
import { findVoteForUser } from "@/lib/entityId";
import type { VoteSigned } from "@metacensus/library-api";
import { Button, Card, Chip, ErrorState, LoadingState, SignedRecordMark } from "@metacensus/library-ui";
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
  /** Whether the reader may vote; a non-member's page says how to join once. */
  canVote?: boolean;
  /** A statement the reader has voted on: its text, their position and the split. */
  compact?: boolean;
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
  canVote = true,
  compact = false,
}: StatementCardViewProps) {
  const own = mine?.content && positionOf(mine.content.position);
  return (
    <Card
      level={2}
      title={statement.content.description}
      meta={
        statement.recorded && (
          <>
            {!compact && `Proposed ${formatDate(statement.recorded)}${author ? ` by ${author}` : ""}`}
            <SignedRecordMark record={statement} readAs="metacensus.v1.Prop" className={compact ? undefined : "ms-1.5"} />
          </>
        )
      }
      tags={own && <Chip family={own.chip}>Your vote: {own.label}</Chip>}
      actions={
        <>
          {canVote && (
            <Button variant={mine ? "secondary" : "primary"} onClick={onVote}>
              {mine ? "Change your vote" : "Vote"}
            </Button>
          )}
          {votes?.length ? (
            <Button variant="text" onClick={onViewVotes}>
              View votes
            </Button>
          ) : (
            <span className="text-sm text-mc-ink-secondary">No votes yet</span>
          )}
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
  /** Whether the reader may vote. */
  canVote: boolean;
  /** Called once a vote on this statement is cast. */
  onCast: () => void;
};

export function StatementCard({ topicId, statement, author, votes: topicVotes, userId, canVote, onCast }: StatementCardProps) {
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
        canVote={canVote}
        compact={!!mine}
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
        onCast={onCast}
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
