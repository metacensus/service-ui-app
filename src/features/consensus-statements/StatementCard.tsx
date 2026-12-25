import { VoteMeters } from "@/features/topic-dashboard";
import { formatDate } from "@/lib/date";
import { findVoteForUser } from "@/lib/entityId";
import type { Member, VoteSigned } from "@metacensus/library-api";
import { Button, Card, Chip, ErrorState, LoadingState, SignedRecordMark } from "@metacensus/library-ui";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { memberListQuery } from "@/features/members/queries";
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
  /** The topic's members, whom the split is counted out of; `undefined` until `status` is `success`. */
  members: readonly Member[] | undefined;
  /** Of the votes and the members together. */
  status: "pending" | "error" | "success";
  /** Which read failed, when `status` is `error`. */
  failed?: "votes" | "members";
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
  members,
  status,
  failed,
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
            <SignedRecordMark record={statement} readAs="metacensus.v1.Prop" className="ms-1.5" />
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
        <LoadingState label="Loading the tally" lines={1} />
      ) : status === "error" ? (
        <ErrorState onRetry={onRetry}>
          {failed === "members" ? "Could not load the members the votes are counted out of" : "Could not load the votes"}: {error}
        </ErrorState>
      ) : (
        <VoteMeters prop={statement} votes={votes ?? []} members={members ?? []} />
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
  const members = useQuery(memberListQuery(topicId));
  const reads = [
    { name: "votes", read: votes },
    { name: "members", read: members },
  ] as const;
  // A failed refetch that still has data keeps the meter.
  const failed = reads.find(({ read }) => read.status === "error" && read.data === undefined);
  const status = failed ? "error" : reads.every(({ read }) => read.data !== undefined) ? "success" : "pending";
  const [voting, setVoting] = useState(false);
  const [viewing, setViewing] = useState(false);
  const mine = findVoteForUser(votes.data, userId);

  return (
    <>
      <StatementCardView
        statement={statement}
        author={author}
        votes={votes.data}
        members={members.data}
        status={status}
        failed={failed?.name}
        error={failed?.read.error?.message}
        onRetry={() => reads.forEach(({ read }) => void read.refetch())}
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
