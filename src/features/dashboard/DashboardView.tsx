import {
  Button,
  Card,
  DataTable,
  EmptyState,
  EntityRef,
  ErrorState,
  LoadingState,
  PageHeader,
  type DataTableColumn,
  type LinkProps,
} from "@metacensus/library-ui";
import { CreateTopicDialog } from "@/features/topics/components/CreateTopicDialog";
import { LINE_NAMES } from "@/features/topic-dashboard/model/open";
import { formatDate } from "@/lib/date";
import { useState } from "react";
import { OpenLine } from "./OpenLine";
import { type TopicOpen, type TopicRef, type TopicRow } from "./model";

export type DashboardState =
  | { kind: "loading" }
  | { kind: "error" }
  | {
      kind: "ready";
      name?: string;
      rows: TopicRow[];
      /** Per topic, by name. */
      open: TopicOpen[];
      /** Asks again for every topic's failed reads. */
      retryOpen: () => void;
      recent: TopicRef[];
    };

type Link = (to: string) => { href: string; linkProps: LinkProps };

const topicPath = (id: string) => `/topics/${id}/topic-dashboard`;

/** `EntityRef` draws a bare anchor; the app's other inline links are underlined. */
const TopicLink = ({ topic, link }: { topic: TopicRef; link: Link }) => (
  <span className="[&_a]:underline [&_a]:underline-offset-2">
    <EntityRef kind="Topic" {...link(topicPath(topic.id))}>
      {topic.name}
    </EntityRef>
  </span>
);

const sentence = (items: string[]) => items.join(", ");

function OpenCard({
  open,
  retryOpen,
  link,
}: {
  open: TopicOpen[];
  retryOpen: () => void;
  link: Link;
}) {
  const sections = open.filter((item) => item.lines.length > 0 || item.lost.length > 0);
  const title = "Open for you";
  const outage = open.length > 0 && open.every((item) => item.lost.length > 0 && item.lines.length === 0);
  const arriving = open.some((item) => item.arriving);
  const settled = !arriving && sections.length === 0;
  const goToTopics = link("/topics");
  return (
    <Card title={title} level={2} className="mt-6">
      <div className="flex flex-col gap-4">
        {outage ? (
          <ErrorState onRetry={retryOpen}>Could not load what is open for you.</ErrorState>
        ) : (
          sections.map(({ topic, lines, lost, retry }) => (
            <section key={topic.id} className="flex flex-col gap-2">
              <h3 className="text-base font-semibold">
                <TopicLink topic={topic} link={link} />
              </h3>
              {lines.length > 0 && (
                <ul className="flex flex-col gap-3">
                  {lines.map((line) => (
                    <OpenLine key={line.key} topicId={topic.id} line={line} link={link} />
                  ))}
                </ul>
              )}
              {lost.length > 0 && (
                <ErrorState onRetry={retry}>
                  Could not load {sentence(lost.map(({ key }) => LINE_NAMES[key]))}.
                </ErrorState>
              )}
            </section>
          ))
        )}
        {arriving && <LoadingState label="Loading what is open for you" />}
        {settled && (
          <EmptyState
            title="Nothing waits on you."
            action={
              <Button variant="primary" href={goToTopics.href} {...goToTopics.linkProps}>
                Go to Topics
              </Button>
            }
          >
            New papers and proposals appear here as they are made. Review items are counted on each topic&apos;s dashboard.
          </EmptyState>
        )}
      </div>
    </Card>
  );
}

export function DashboardView({
  state,
  link,
  onRetry,
}: {
  state: DashboardState;
  link: Link;
  onRetry: () => void;
}) {
  const [creating, setCreating] = useState(false);
  if (state.kind === "loading") return <LoadingState label="Loading your dashboard" />;
  if (state.kind === "error")
    return <ErrorState onRetry={onRetry}>Your dashboard did not load.</ErrorState>;

  const columns: DataTableColumn<TopicRow>[] = [
    {
      key: "name",
      header: "Topic",
      sortable: true,
      render: (row) => <TopicLink topic={row} link={link} />,
    },
    {
      key: "joined",
      header: "Joined",
      sortable: true,
      value: (row) => row.joined ?? "",
      render: (row) => (row.joined ? formatDate(row.joined) : "—"),
    },
  ];

  const topics = link("/topics");
  const filterLabel = "Filter topics";
  return (
    <>
      <PageHeader title={state.name ? `Hello, ${state.name}` : "Hello"} />
      {state.rows.length === 0 ? (
        <>
          <EmptyState
            title="You are in no topic yet."
            action={
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" href={topics.href} {...topics.linkProps}>
                  Go to Topics
                </Button>
                <Button onClick={() => setCreating(true)}>Create topic</Button>
              </div>
            }
          >
            Join a topic to vote on its papers and statements, or start one.
          </EmptyState>
          <CreateTopicDialog open={creating} onClose={() => setCreating(false)} />
        </>
      ) : (
        <>
          <OpenCard open={state.open} retryOpen={state.retryOpen} link={link} />
          <Card title="Your topics" level={2} className="mt-6">
            <p aria-hidden="true" className="mb-2 text-sm text-muted-foreground">{filterLabel}</p>
            <DataTable
              className="[contain:inline-size]"
              label="Your topics"
              filterLabel={filterLabel}
              rows={state.rows}
              columns={columns}
              rowKey={(row) => row.id}
            />
          </Card>
        </>
      )}
      {state.recent.length > 0 && (
        <Card title="Recently viewed" level={2} className="mt-6">
          <ul className="flex flex-col gap-1">
            {state.recent.map((topic) => (
              <li key={topic.id}>
                <TopicLink topic={topic} link={link} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
