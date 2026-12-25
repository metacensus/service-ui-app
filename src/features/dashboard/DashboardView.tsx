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
import { formatDate } from "@/lib/date";
import { type TopicRef, type TopicRow } from "./model";

export type DashboardState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; name?: string; rows: TopicRow[]; recent: TopicRef[] };

type Link = (to: string) => { href: string; linkProps: LinkProps };

const topicPath = (id: string) => `/topics/${id}/topic-dashboard`;

export function DashboardView({
  state,
  link,
  onRetry,
}: {
  state: DashboardState;
  link: Link;
  onRetry: () => void;
}) {
  if (state.kind === "loading") return <LoadingState label="Loading your dashboard" />;
  if (state.kind === "error")
    return <ErrorState onRetry={onRetry}>Your dashboard did not load.</ErrorState>;

  const columns: DataTableColumn<TopicRow>[] = [
    {
      key: "name",
      header: "Topic",
      sortable: true,
      render: (row) => (
        <EntityRef kind="Topic" {...link(topicPath(row.id))}>
          {row.name}
        </EntityRef>
      ),
    },
    {
      key: "awaiting",
      header: "Awaiting your vote",
      sortable: true,
      value: (row) => row.awaiting ?? -1,
      render: (row) => row.awaiting ?? "—",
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
  return (
    <>
      <PageHeader title={state.name ? `Hello, ${state.name}` : "Hello"} />
      {state.rows.length === 0 ? (
        <EmptyState
          title="View Topics"
          action={
            <Button variant="primary" href={topics.href} {...topics.linkProps}>
              Go to Topics
            </Button>
          }
        >
          Open a topic to explore and review the results of peer-reviewed papers.
        </EmptyState>
      ) : (
        <Card title="Your topics" level={2} className="mt-6">
          <DataTable
            className="[contain:inline-size]"
            label="Your topics"
            filterLabel="Filter topics"
            rows={state.rows}
            columns={columns}
            rowKey={(row) => row.id}
          />
        </Card>
      )}
      {state.recent.length > 0 && (
        <Card title="Recently viewed" level={2} className="mt-6">
          <ul className="flex flex-col gap-1">
            {state.recent.map((topic) => (
              <li key={topic.id}>
                <EntityRef kind="Topic" {...link(topicPath(topic.id))}>
                  {topic.name}
                </EntityRef>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
