import { GuidelineFacts } from "@/features/analysis";
import { VoteMeters } from "@/features/topic-dashboard";
import { formatDate } from "@/lib/date";
import { findVoteForUser } from "@/lib/entityId";
import { Prop_Type, type VoteSigned } from "@metacensus/library-api";
import { Button, Card, Chip, ErrorState, LoadingState, SignedRecordMark } from "@metacensus/library-ui";
import type { UseQueryResult } from "@tanstack/react-query";
import { useRef, type ReactNode, type Ref } from "react";
import type { Prop } from "../../../types/Prop";
import { kindOf, positionOf, voteSubject, votesOfProp } from "./positions";
import { VoteForm } from "./VoteForm";
import { VoteReasons } from "./VoteReasons";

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
  /** The vote form, open in the card beside the members' reasons. */
  form?: ReactNode;
  /** Receives the card's Vote button, which takes focus back when the form closes. */
  voteRef?: Ref<HTMLButtonElement>;
  /** Whether the reader may vote; a non-member's page says how to join once. */
  canVote?: boolean;
  /** A statement the reader has voted on: its text, their position and the split. */
  compact?: boolean;
  /** What a kind adds under the title. */
  detail?: ReactNode;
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
  form,
  voteRef,
  canVote = true,
  compact = false,
  detail,
}: StatementCardViewProps) {
  const own = mine?.content && positionOf(mine.content.position);
  return (
    <Card
      level={2}
      title={form ? `Vote on ${voteSubject(statement.content.type).noun}` : statement.content.description}
      meta={
        statement.recorded && (
          <>
            {!compact && `Proposed ${formatDate(statement.recorded)}${author ? ` by ${author}` : ""}`}
            <SignedRecordMark record={statement} readAs="metacensus.v1.Prop" className={compact ? undefined : "ms-1.5"} />
          </>
        )
      }
      tags={
        <>
          <Chip family="grey">{kindOf(statement)}</Chip>
          {own && <Chip family={own.chip}>Your vote: {own.label}</Chip>}
        </>
      }
      actions={
        <>
          {canVote && !form && (
            <Button ref={voteRef} variant={mine ? "secondary" : "primary"} onClick={onVote}>
              {mine ? "Change your vote" : "Vote"}
            </Button>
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
        <div className="grid gap-4">
          {detail}
          <VoteMeters votes={votes ?? []} />
          {form ? (
            <div className="grid gap-4 md:grid-cols-2">
              <section aria-label="Members' reasons" className="grid content-start gap-3">
                <VoteReasons statement={statement.content.description} votes={votes ?? []} />
              </section>
              {form}
            </div>
          ) : (
            !canVote && !!votes?.length && (
              <VoteReasons statement={statement.content.description} votes={votes} />
            )
          )}
        </div>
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
  /** The vote form is open in this card. */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** Called once a vote on this statement is cast. */
  onCast: () => void;
};

export function StatementCard({ topicId, statement, author, votes: topicVotes, userId, canVote, open, onOpen, onClose, onCast }: StatementCardProps) {
  const votes = {
    ...topicVotes,
    data: topicVotes.data && votesOfProp(topicVotes.data, statement.id),
  };
  const mine = findVoteForUser(votes.data, userId);
  const voteButton = useRef<HTMLButtonElement>(null);

  return (
    <StatementCardView
      statement={statement}
      author={author}
      votes={votes.data}
      status={votes.status}
      error={votes.error?.message}
      onRetry={() => void votes.refetch()}
      mine={mine}
      canVote={canVote}
      compact={!!mine && !open}
      detail={
        statement.content.type === Prop_Type.GuidelineStatement ? (
          <GuidelineFacts topicId={topicId} statement={statement} />
        ) : undefined
      }
      onVote={onOpen}
      voteRef={voteButton}
      form={
        open && canVote ? (
          <VoteForm
            topicId={topicId}
            statement={statement}
            userId={userId}
            mine={mine}
            autoFocus
            onCancel={() => {
              onClose();
              // The Vote button is back once the card closes.
              window.requestAnimationFrame(() => voteButton.current?.focus());
            }}
            onCast={onCast}
          />
        ) : undefined
      }
    />
  );
}
