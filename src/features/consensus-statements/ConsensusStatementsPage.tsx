import { useGetUserId } from "@/hooks/useGetUserId";
import { isMember, useTopicMembers, useUsers } from "@/features/members";
import { useProps, useTopicVotes } from "@/hooks/useProps";
import { sameEntityId } from "@/lib/entityId";
import { useRouterLink } from "@/lib/routerLink";
import { useTopic } from "@/hooks/useTopics";
import type { Prop } from "../../../types/Prop";
import { Button, EmptyState, ErrorState, LoadingState } from "@metacensus/library-ui";
import { useEffect, useRef, useState } from "react";
import { isGuideline, nextWaiting, sectionsOf, statementsOf } from "./statements";
import { ProposeStatementDialog } from "./ProposeStatementDialog";
import { StatementCard } from "./StatementCard";

/** The anchor of a statement's card on this page. */
const statementAnchor = (id: string) => `statement-${id}`;

const noun = (count: number) => `${count} ${count === 1 ? "statement" : "statements"}`;

export function ConsensusStatementsPage({ topicId }: { topicId: string }) {
  const props = useProps(topicId);
  const votes = useTopicVotes(topicId);
  const users = useUsers();
  const topic = useTopic(topicId);
  const { userId } = useGetUserId();
  const { members, isPending: membersPending, isError: membersError, refetch: refetchMembers } = useTopicMembers(topicId);
  const member = !!members && !!userId && isMember(members, userId);
  const [proposing, setProposing] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const [focusAfter, setFocusAfter] = useState<{ cast: string; target: string }>();
  const [voted, setVoted] = useState(false);
  const dashboard = useRouterLink()(`/topics/${topicId}/topic-dashboard`);

  // The list draws once who may vote, and what they voted, are known, so it sorts into its sections once.
  const settling = props.isPending || membersPending || (member && votes.isPending);
  const statements = props.data ? statementsOf(props.data) : [];
  const sections = member ? sectionsOf(statements, votes.data, userId) : undefined;
  const waiting = sections?.waiting ?? [];

  // Casting a vote moves focus to the next card that waits; when none does, it stays on the cast
  // card, which now shows the vote. The card moves between sections, so focus is set by anchor
  // once the list has re-sorted.
  const waitingIds = useRef<readonly string[]>([]);
  useEffect(() => {
    if (!focusAfter || !sections?.voted.some((statement) => statement.id === focusAfter.cast)) return;
    document.getElementById(statementAnchor(focusAfter.target))?.focus();
    setFocusAfter(undefined);
  }, [focusAfter, sections]);

  // A link ending `#statement-<id>` finds its card once the list is in its final layout.
  const scrolled = useRef(false);
  const listed = !settling && statements.length > 0;
  useEffect(() => {
    if (scrolled.current || !listed) return;
    const id = decodeURIComponent(window.location.hash.slice(1));
    const card = id ? document.getElementById(id) : null;
    if (!card) return;
    scrolled.current = true;
    card.scrollIntoView();
  }, [listed]);

  const card = (statement: Prop) => (
    <li key={statement.id} id={statementAnchor(statement.id)} tabIndex={-1} className="scroll-mt-4 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">
      <StatementCard
        topicId={topicId}
        statement={statement}
        author={users.data?.find((user) => sameEntityId(user.id, statement.authorId))?.name}
        votes={votes}
        userId={userId}
        canVote={member}
        open={openId === statement.id}
        onOpen={() => {
          // The order the voter saw is where "next" is read, before the votes re-sort it.
          waitingIds.current = waiting.map((waiter) => waiter.id);
          setFocusAfter(undefined);
          setOpenId(statement.id);
        }}
        onClose={() => {
          setFocusAfter(undefined);
          setOpenId(undefined);
        }}
        onCast={() => {
          setFocusAfter({ cast: statement.id, target: nextWaiting(waitingIds.current, statement.id) });
          setOpenId(undefined);
          setVoted(true);
        }}
      />
    </li>
  );

  const propose = (
    <Button variant="secondary" onClick={() => setProposing(true)}>
      Propose a statement
    </Button>
  );

  return (
    <div className="mt-6 grid gap-4">
      {membersError && (
        <ErrorState onRetry={() => void refetchMembers()}>
          Could not read this topic&apos;s members, so Vote is hidden.
        </ErrorState>
      )}

      {!member && !settling && !membersError && statements.some(isGuideline) && (
        <p role="status" className="text-sm">
          Only this topic&apos;s members can see the evidence questions guideline statements rest on.
        </p>
      )}

      <LoadingState label="Loading statements" loading={settling || props.isFetching || votes.isFetching}>
        {!settling && (
          <div className="grid gap-4">
            {props.isError ? (
              <ErrorState onRetry={() => props.refetch()}>
                Could not load this topic&apos;s statements: {props.error.message}
              </ErrorState>
            ) : statements.length === 0 ? (
              <EmptyState title="No statements yet" action={member ? propose : undefined}>
                Propose a statement for the topic&apos;s members to vote on.
              </EmptyState>
            ) : sections ? (
              <>
                <section aria-labelledby="statements-waiting" className="grid gap-4">
                  <h2 id="statements-waiting" className="text-lg font-semibold">
                    Waiting on your vote ({waiting.length})
                  </h2>
                  <p role="status" className="text-sm">
                    {waiting.length > 0
                      ? voted && `${noun(waiting.length)} left to vote on.`
                      : (
                        <>
                          You have voted on every statement.{" "}
                          <a href={dashboard.href} {...dashboard.linkProps}>
                            Back to the topic dashboard
                          </a>
                        </>
                      )}
                  </p>
                  {waiting.length > 0 && <ul className="grid gap-4">{waiting.map(card)}</ul>}
                </section>
                {sections.voted.length > 0 && (
                  <section aria-labelledby="statements-voted" className="grid gap-4">
                    <h2 id="statements-voted" className="text-lg font-semibold">
                      You voted ({sections.voted.length})
                    </h2>
                    <ul className="grid gap-4">{sections.voted.map(card)}</ul>
                  </section>
                )}
              </>
            ) : (
              <ul className="grid gap-4">{statements.map(card)}</ul>
            )}
          </div>
        )}
      </LoadingState>

      {member && !settling && (props.isError || statements.length > 0) && <div>{propose}</div>}

      <ProposeStatementDialog
        open={proposing}
        onClose={() => setProposing(false)}
        topicId={topicId}
        topicName={topic.data?.name}
      />
    </div>
  );
}
