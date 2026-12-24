import { memberName, useTopicMembers, useUsers } from "@/features/members";
import { papersQuery } from "@/features/papers";
import { propsQuery, topicVotesQuery } from "@/hooks/useProps";
import { useSelf } from "@/hooks/useGetUserId";
import { taggedName } from "@/lib/accountTag";
import { useRouterLink } from "@/lib/routerLink";
import { Button, Card, DescriptionList, EmptyState, ErrorState, LoadingState, Meter, counted, longDate, plural } from "@metacensus/library-ui";
import type { Run } from "@metacensus/library-api";
import { useQueries } from "@tanstack/react-query";
import { retryFailed } from "../data/read";
import { useExtraction, type Extraction, type Part } from "../data/reads";
import { runOutcomes } from "../model";
import { askingToJoin, memberRows } from "../model/members";
import { pagesOf } from "../model/pages";

/** The members the panel lists before it points to the Contributors page for the rest. */
const MEMBER_LIMIT = 8;

const count = (n: number) => n.toLocaleString("en-US");

/** What a part of the run shows while its reads have not arrived: that they failed, with a retry, or that they are on their way. */
const Unread = ({ part, label, failed }: { part: Part<unknown>; label: string; failed: string }) =>
  part.isError ? <ErrorState onRetry={() => void part.refetch()}>{failed}</ErrorState> : <LoadingState label={label} lines={1} />;

/** The run, its papers' outcomes from the run itself, then the parts that wait on reads of their own: the result rows and the review. */
const RunBody = ({ topicId, run, extraction }: { topicId: string; run: Run; extraction: Extraction }) => {
  const routerLink = useRouterLink();
  const pages = pagesOf(topicId);
  const extractionLink = routerLink(pages.extraction);
  const reviewLink = routerLink(pages.review);
  const { rows, review } = extraction;
  const outcomes = runOutcomes(run);
  const link = (value: string) => (
    <a href={extractionLink.href} {...extractionLink.linkProps} className="underline">
      {value}
    </a>
  );
  const engine = run.engine && `${run.engine.name} ${run.engine.version}`.trim();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <a href={extractionLink.href} {...extractionLink.linkProps} className="text-sm font-semibold underline [overflow-wrap:anywhere]">
          {run.name}
        </a>
        <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{[run.recorded && longDate(new Date(run.recorded)), engine].filter(Boolean).join(" · ")}</span>
      </div>
      <DescriptionList
        items={[
          { label: "Papers extracted", value: link(count(outcomes.extracted)) },
          { label: "Papers failed", value: link(count(outcomes.failed)) },
          {
            label: "Result rows",
            value:
              rows.data !== undefined ? (
                link(count(rows.data))
              ) : rows.isError ? (
                <>
                  Could not load the rows.
                  <Button variant="text" onClick={() => void rows.refetch()}>
                    Try again
                  </Button>
                </>
              ) : (
                "Loading"
              ),
          },
        ]}
      />
      {review.data === undefined ? (
        <Unread part={review} label="Loading the review" failed="Could not load how far the review has come." />
      ) : review.data.overall.total === 0 ? (
        <p className="text-sm text-muted-foreground">No review items are selected in this run.</p>
      ) : (
        <Meter
          label={
            <a href={reviewLink.href} {...reviewLink.linkProps} className="underline">
              Review items judged
            </a>
          }
          value={review.data.overall.judged}
          max={review.data.overall.total}
          valueText={`${count(review.data.overall.judged)} of ${count(review.data.overall.total)} review ${plural(review.data.overall.total, "item", "items")} judged`}
        />
      )}
    </div>
  );
};

/** The topic's selected run, how far its review has come, and the way to the Workbench. */
const SelectedRun = ({ topicId }: { topicId: string }) => {
  const workbench = useRouterLink()(pagesOf(topicId).workbench);
  const extraction = useExtraction(topicId);
  const { run, read, noneSealed, unknownRun } = extraction;
  const body = () => {
    if (read.isError) return <ErrorState onRetry={() => void read.refetch()}>Could not load the run.</ErrorState>;
    if (run === undefined) return <LoadingState label="Loading the run" />;
    if (!run && unknownRun) return <EmptyState>Unknown run.</EmptyState>;
    if (!run && noneSealed) return <EmptyState>No sealed run yet.</EmptyState>;
    if (!run) return <EmptyState>No run yet. A run appears here once the topic&apos;s papers are extracted.</EmptyState>;
    return <RunBody topicId={topicId} run={run} extraction={extraction} />;
  };
  return (
    <Card
      title="Run"
      level={2}
      actions={
        <Button variant="secondary" href={workbench.href} {...workbench.linkProps}>
          Open the Workbench
        </Button>
      }
    >
      {body()}
    </Card>
  );
};

/** Each member with their join date and latest act, and the people asking to join. */
const Members = ({ topicId }: { topicId: string }) => {
  const contributors = useRouterLink()(pagesOf(topicId).contributors);
  const self = useSelf().data?.id;
  const members = useTopicMembers(topicId);
  const [papers, props, votes] = useQueries({ queries: [papersQuery(topicId), propsQuery(topicId), topicVotesQuery(topicId)] });
  const users = useUsers();
  const to = { href: contributors.href, ...contributors.linkProps };

  // The member list serves the panel; when each member last acted, and who is asking to join, serve their own parts.
  const actReads = [papers, props, votes];
  const askReads = [props, votes];
  const lostActs = actReads.filter((read) => read.isError);
  const lostAsks = askReads.filter((read) => read.isError);
  const arriving = (reads: typeof actReads) => reads.some((read) => read.isPending);

  const body = () => {
    if (members.isError) return <ErrorState onRetry={() => void members.refetch()}>Could not load the members.</ErrorState>;
    if (!members.members) return <LoadingState label="Loading the members" />;
    const joined = members.members;
    const acted = papers.data && props.data && votes.data;
    const rows = acted ? memberRows(joined, papers.data, props.data, votes.data) : memberRows(joined, [], [], []);
    const asking = props.data && votes.data ? askingToJoin(props.data, votes.data, joined) : [];
    const nameOf = (userId: string) => {
      const member = joined.find((m) => m.id === userId);
      return member ? memberName(member) : taggedName((users.data ?? []).find((user) => user.id === userId)?.name ?? "", userId);
    };
    if (rows.length === 0 && asking.length === 0 && askReads.every((read) => read.data))
      return (
        <EmptyState
          action={
            <Button variant="secondary" {...to}>
              Contributors
            </Button>
          }
        >
          No one has joined this topic yet. People ask to join from the Contributors page.
        </EmptyState>
      );
    return (
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col divide-y divide-border">
          {rows.slice(0, MEMBER_LIMIT).map((row) => (
            <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-1.5 text-sm">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <a {...to} className="font-medium underline">
                  {nameOf(row.id)}
                </a>
                {row.id === self && <span className="ml-2 text-xs font-semibold text-muted-foreground">You</span>}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {[
                  row.joined && `joined ${longDate(new Date(row.joined))}`,
                  acted && (row.lastActed ? `last acted ${longDate(new Date(row.lastActed))}` : "no acts yet"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </li>
          ))}
        </ul>
        {lostActs.length > 0 ? (
          <ErrorState onRetry={retryFailed(lostActs)}>Could not load when members last acted.</ErrorState>
        ) : (
          arriving(actReads) && <LoadingState label="Loading when members last acted" lines={1} />
        )}
        {rows.length > MEMBER_LIMIT && (
          <a {...to} className="text-sm underline">
            All {count(rows.length)} members
          </a>
        )}
        {lostAsks.length > 0 ? (
          <ErrorState onRetry={retryFailed(lostAsks)}>Could not load who is asking to join.</ErrorState>
        ) : (
          arriving(askReads) && <LoadingState label="Loading who is asking to join" lines={1} />
        )}
        {asking.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold">
              <a {...to} className="underline">
                {count(asking.length)} asking to join
              </a>
            </h3>
            <ul className="flex flex-col text-sm">
              {asking.map((ask) => (
                <li key={ask.userId} className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{nameOf(ask.userId)}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{counted(ask.for, "member", "members")} for</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  };

  return (
    <Card
      title="Members"
      level={2}
      meta={members.members && counted(members.members.length, "member", "members")}
      actions={
        <Button variant="text" {...to}>
          Contributors
        </Button>
      }
    >
      {body()}
    </Card>
  );
};

/** The topic's selected run beside its members. */
const RunAndMembers = ({ topicId }: { topicId: string }) => (
  <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
    <SelectedRun topicId={topicId} />
    <Members topicId={topicId} />
  </div>
);

export default RunAndMembers;
