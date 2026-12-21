import { runsQuery } from "@/features/extraction";
import { memberName, useTopicMembers, useUsers } from "@/features/members";
import { papersQuery } from "@/features/papers";
import { propsQuery, topicVotesQuery } from "@/hooks/useProps";
import { useSelf } from "@/hooks/useGetUserId";
import { taggedName } from "@/lib/accountTag";
import { useRouterLink } from "@/lib/routerLink";
import { Button, Card, DescriptionList, EmptyState, ErrorState, LoadingState, Meter } from "@metacensus/library-ui";
import type { Run } from "@metacensus/library-api";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useExtraction, type Extraction } from "../data/reads";
import { askingToJoin, fullDate, memberRows } from "../model/members";

/** The members the panel lists before it points to the Contributors page for the rest. */
const MEMBER_LIMIT = 8;

const count = (n: number) => n.toLocaleString("en-US");

/** The run `useExtraction` reads, so the name and date come from the same run as the counts. */
const useReadRun = (topicId: string, runId: string | null) =>
  useQuery({ ...runsQuery(topicId), select: (runs) => runs.find((run) => run.id === runId) ?? null });

const RunBody = ({ topicId, run, extraction }: { topicId: string; run: Run; extraction: Extraction }) => {
  const routerLink = useRouterLink();
  const extractionLink = routerLink(`/topics/${topicId}/topic-review/schema`);
  const reviewLink = routerLink(`/topics/${topicId}/topic-review`);
  const { summary } = extraction;
  const link = (value: string) => (
    <a href={extractionLink.href} {...extractionLink.linkProps} className="underline">
      {value}
    </a>
  );
  if (!summary) return <LoadingState label="Loading the latest run" />;
  const { judged, total } = summary.overall;
  const engine = run.engine && `${run.engine.name} ${run.engine.version}`.trim();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <a href={extractionLink.href} {...extractionLink.linkProps} className="text-sm font-semibold underline">
          {run.name}
        </a>
        <span className="text-xs text-muted-foreground">{[run.recorded && fullDate(run.recorded), engine].filter(Boolean).join(" · ")}</span>
      </div>
      <DescriptionList
        items={[
          { label: "Papers extracted", value: link(count(summary.extracted)) },
          { label: "Papers failed", value: link(count(summary.failed)) },
          { label: "Result rows", value: link(count(summary.rows)) },
        ]}
      />
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">No review items are selected in this run.</p>
      ) : (
        <Meter
          label={
            <a href={reviewLink.href} {...reviewLink.linkProps} className="underline">
              Review items judged
            </a>
          }
          value={judged}
          max={total}
          valueText={`${count(judged)} of ${count(total)} review ${total === 1 ? "item" : "items"} judged`}
        />
      )}
    </div>
  );
};

/** The topic's latest run, how far its review has come, and the way to the Workbench. */
const LatestRun = ({ topicId }: { topicId: string }) => {
  const workbench = useRouterLink()(`/topics/${topicId}/topic-workbench`);
  const extraction = useExtraction(topicId);
  const latest = useReadRun(topicId, extraction.runId);
  const run = latest.data;
  const body = () => {
    if (latest.isError || extraction.isError)
      return (
        <ErrorState
          onRetry={() => {
            void latest.refetch();
            void extraction.refetch();
          }}
        >
          Could not load the latest run.
        </ErrorState>
      );
    if (latest.isPending) return <LoadingState label="Loading the latest run" />;
    if (!run) return <EmptyState>No run yet. A run appears here once the topic&apos;s papers are extracted.</EmptyState>;
    return <RunBody topicId={topicId} run={run} extraction={extraction} />;
  };
  return (
    <Card
      title="Latest run"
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
  const contributors = useRouterLink()(`/topics/${topicId}/topic-contributors`);
  const self = useSelf().data?.id;
  const members = useTopicMembers(topicId);
  const [papers, props, votes] = useQueries({ queries: [papersQuery(topicId), propsQuery(topicId), topicVotesQuery(topicId)] });
  const users = useUsers();
  const reads = [members, papers, props, votes];
  const to = { href: contributors.href, ...contributors.linkProps };

  const body = () => {
    if (reads.some((read) => read.isError))
      return (
        <ErrorState onRetry={() => void Promise.all(reads.filter((read) => read.isError).map((read) => read.refetch()))}>
          Could not load the members.
        </ErrorState>
      );
    if (reads.some((read) => read.isPending) || !members.members || !papers.data || !props.data || !votes.data)
      return <LoadingState label="Loading the members" />;
    const joined = members.members;
    const rows = memberRows(joined, papers.data, props.data, votes.data);
    const asking = askingToJoin(props.data, votes.data, joined);
    const nameOf = (userId: string) => {
      const member = joined.find((m) => m.id === userId);
      return member ? memberName(member) : taggedName((users.data ?? []).find((user) => user.id === userId)?.name ?? "", userId);
    };
    if (rows.length === 0 && asking.length === 0)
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
              <span>
                <a {...to} className="font-medium underline">
                  {nameOf(row.id)}
                </a>
                {row.id === self && <span className="ml-2 text-xs font-semibold text-muted-foreground">You</span>}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {row.joined && `joined ${fullDate(row.joined)} · `}
                {row.lastActed ? `last acted ${fullDate(row.lastActed)}` : "no acts yet"}
              </span>
            </li>
          ))}
        </ul>
        {rows.length > MEMBER_LIMIT && (
          <a {...to} className="text-sm underline">
            All {count(rows.length)} members
          </a>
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
                  <span>{nameOf(ask.userId)}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{count(ask.for)} for</span>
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
      meta={members.members && `${count(members.members.length)} ${members.members.length === 1 ? "member" : "members"}`}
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

/** The topic's latest run beside its members. */
const RunAndMembers = ({ topicId }: { topicId: string }) => (
  <div className="grid gap-4 lg:grid-cols-2">
    <LatestRun topicId={topicId} />
    <Members topicId={topicId} />
  </div>
);

export default RunAndMembers;
