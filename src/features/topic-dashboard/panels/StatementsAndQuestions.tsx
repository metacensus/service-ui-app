import { evidenceQuestionsQuery, isUnclaimed } from "@/features/analysis";
import { memberName, useTopicMembers, type TopicMember } from "@/features/members";
import { propsQuery, topicVotesQuery } from "@/hooks/queries";
import { useRouterLink } from "@/lib/routerLink";
import { Button, Card, EmptyState, ErrorState, LoadingState, SignedRecordMark, StatusChip, counted } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { retryFailed } from "../data/read";
import { pagesOf } from "../model/pages";
import { questionRows, statementRows, type QuestionRow, type StatementRow } from "../model/statements";
import { useMember } from "./useMember";

/** How many of each the panel lists before the page that holds them all. */
const LIMIT = 5;

/** The positions a statement's members are in, each with the ink its share of the bar is drawn in. */
const SEGMENTS = [
  { key: "for", label: "for", ink: "bg-[var(--mc-tone-positive-ink)]" },
  { key: "against", label: "against", ink: "bg-[var(--mc-tone-problem-ink)]" },
  { key: "abstain", label: "abstained", ink: "bg-[var(--mc-tone-neutral-ink)]" },
  { key: "notVoted", label: "not voted", ink: "bg-[var(--mc-surface)]" },
] as const;

/** A bar over a statement's members, each position's share in its own tone; the counts beneath say the same in words. */
const VoteBar = ({ row }: { row: StatementRow }) => (
  <div
    role="img"
    aria-label={`${SEGMENTS.map(({ key, label }) => `${row[key]} ${label}`).join(", ")}, of ${counted(row.members, "member", "members")}`}
    className="flex h-2 w-full gap-px overflow-hidden rounded-full border border-border bg-[var(--mc-ground)]"
  >
    {SEGMENTS.filter(({ key }) => row[key] > 0).map(({ key, ink }) => (
      <span key={key} className={ink} style={{ flex: `${row[key]} 1 0` }} />
    ))}
  </div>
);

const Statement = ({ topicId, row }: { topicId: string; row: StatementRow }) => {
  const page = useRouterLink()(pagesOf(topicId).statements);
  const { statement } = row;
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-baseline gap-2">
        <a href={page.href} {...page.linkProps} title={statement.content.description} className="line-clamp-3 min-w-0 text-sm [overflow-wrap:anywhere]">
          {statement.content.description}
        </a>
        <span className="flex shrink-0 items-baseline">
          {row.level && <StatusChip tone="neutral">{row.level}</StatusChip>}
          <SignedRecordMark record={statement} readAs="metacensus.v1.Prop" className="ms-1.5" />
        </span>
      </div>
      <VoteBar row={row} />
      <p className="text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
        {row.members === 0 ? (
          "No members to count yet"
        ) : (
          <>
            <b className="font-semibold">
              {row.for} of {counted(row.members, "member", "members")} for
            </b>
            {` · ${row.against} against · ${row.abstain} abstained · ${row.notVoted} not voted`}
          </>
        )}
      </p>
    </li>
  );
};

/** An evidence question; `people` is absent while the members' read has not arrived, and the holders are then counted, not named. */
const Question = ({ topicId, row, people, namesLost }: { topicId: string; row: QuestionRow; people: readonly TopicMember[] | undefined; namesLost: boolean }) => {
  const page = useRouterLink()(pagesOf(topicId).question(row.id));
  const name = (userId: string) => {
    const person = people?.find((member) => member.id === userId);
    return person ? memberName(person) : userId;
  };
  const submitted = row.holders.filter((holder) => holder.submitted).length;
  return (
    <li className="flex min-w-0 flex-col gap-0.5">
      <a href={page.href} {...page.linkProps} title={row.text} className="line-clamp-3 min-w-0 text-sm [overflow-wrap:anywhere]">
        {row.text}
      </a>
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {[
          row.category,
          counted(row.papers, "paper", "papers"),
          row.holders.length === 0
            ? "Unclaimed"
            : `Held by ${people ? row.holders.map((holder) => name(holder.userId)).join(", ") : counted(row.holders.length, "holder", "holders")}${namesLost ? " (names could not load)" : ""} · ${submitted} of ${counted(row.holders.length, "holder", "holders")} submitted`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </li>
  );
};

/** The topic's statements with how its members' votes stand, and its evidence questions with how far they are answered. */
const StatementsAndQuestions = ({ topicId }: { topicId: string }) => {
  const { member } = useMember(topicId);
  const props = useQuery(propsQuery(topicId));
  const votes = useQuery(topicVotesQuery(topicId));
  const members = useTopicMembers(topicId);
  const questions = useQuery(evidenceQuestionsQuery(topicId));
  const routerLink = useRouterLink();
  const statementsPage = routerLink(pagesOf(topicId).statements);
  const analysisPage = routerLink(pagesOf(topicId).analysis);
  const unclaimedPage = routerLink(pagesOf(topicId).unclaimed);

  const statementReads = [props, votes, members];

  const statements = props.data && votes.data && members.members ? statementRows(props.data, votes.data, members.members) : null;
  const evidence = questions.data ? questionRows(questions.data) : null;
  const unclaimed = questions.data ? questions.data.filter(isUnclaimed).length : 0;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card
        title="Consensus statements"
        level={2}
        action={
          statements &&
          statements.length > 0 && (
            <Button variant="secondary" href={statementsPage.href} {...statementsPage.linkProps}>
              All {counted(statements.length, "statement", "statements")}
            </Button>
          )
        }
      >
        {statementReads.some((read) => read.isError) ? (
          <ErrorState onRetry={retryFailed(statementReads)}>Could not load the statements.</ErrorState>
        ) : (
          <LoadingState label="Loading the statements" loading={statementReads.some((read) => read.isPending || read.isFetching)}>
            {statements &&
              (statements.length === 0 ? (
                <EmptyState
                  action={
                    <Button variant="secondary" href={statementsPage.href} {...statementsPage.linkProps}>
                      {member ? "Propose a statement" : "Open Statements"}
                    </Button>
                  }
                  title="No statements yet."
                />
              ) : (
                <ul className="flex min-w-0 flex-col gap-4">
                  {statements.slice(0, LIMIT).map((row) => (
                    <Statement key={row.statement.id} topicId={topicId} row={row} />
                  ))}
                </ul>
              ))}
          </LoadingState>
        )}
      </Card>
      <Card
        title="Evidence questions"
        level={2}
        action={
          evidence &&
          evidence.length > 0 && (
            <>
              {unclaimed > 0 && (
                <Button variant="secondary" href={unclaimedPage.href} {...unclaimedPage.linkProps}>
                  {counted(unclaimed, "unclaimed question", "unclaimed questions")}
                </Button>
              )}
              <Button variant="secondary" href={analysisPage.href} {...analysisPage.linkProps}>
                All {counted(evidence.length, "evidence question", "evidence questions")}
              </Button>
            </>
          )
        }
      >
        {questions.isError ? (
          <ErrorState onRetry={retryFailed([questions])}>Could not load the evidence questions.</ErrorState>
        ) : (
          <LoadingState label="Loading the evidence questions" loading={questions.isPending || questions.isFetching}>
            {evidence &&
              (evidence.length === 0 ? (
                <EmptyState
                  action={
                    <Button variant="secondary" href={analysisPage.href} {...analysisPage.linkProps}>
                      Open Analysis
                    </Button>
                  }
                  title="No evidence questions yet."
                >
                  The topic can hold papers without one.
                </EmptyState>
              ) : (
                <ul className="flex min-w-0 flex-col gap-3">
                  {evidence.slice(0, LIMIT).map((row) => (
                    <Question key={row.id} topicId={topicId} row={row} people={members.members} namesLost={members.isError} />
                  ))}
                </ul>
              ))}
          </LoadingState>
        )}
      </Card>
    </div>
  );
};

export default StatementsAndQuestions;
