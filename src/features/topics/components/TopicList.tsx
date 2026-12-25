import { formatDate } from "@/lib/date";
import { AskToJoin } from "@/features/members";
import { Button, DataTable, EmptyState, PlusIcon, type DataTableColumn, SignedRecordMark } from "@metacensus/library-ui";
import type { TopicSigned } from "@metacensus/library-api";
import { Link, useNavigate } from "@tanstack/react-router";
import type { SyntheticEvent } from "react";

const own = (event: SyntheticEvent) => event.stopPropagation();

export type TopicListProps = {
  topics: TopicSigned[];
  /** Each topic's member count by its id; a topic absent here is still counting. */
  memberCounts: Record<string, number>;
  loading: boolean;
  filter: string;
  onFilterChange: (filter: string) => void;
  /** Opens the create dialog, offered when there are no topics. */
  onCreate: () => void;
};

export function TopicList({ topics, memberCounts, loading, filter, onFilterChange, onCreate }: TopicListProps) {
  const navigate = useNavigate();

  const columns: DataTableColumn<TopicSigned>[] = [
    {
      key: "name",
      header: "Topic",
      value: (topic) => `${topic.content?.name} ${topic.content?.description}`,
      sortable: true,
      render: (topic) => (
        <>
          <Link className="font-semibold" to="/topics/$topicId/topic-dashboard" params={{ topicId: topic.id }}>
            {topic.content?.name}
          </Link>
          <SignedRecordMark record={topic} readAs="metacensus.v1.Topic" className="ms-1.5" />
          <p className="text-sm text-muted-foreground line-clamp-2">{topic.content?.description}</p>
        </>
      ),
    },
    {
      key: "created",
      header: "Created",
      value: (topic) => topic.recorded ?? "",
      sortable: true,
      render: (topic) => (topic.recorded ? formatDate(topic.recorded) : "—"),
    },
    {
      key: "members",
      header: "Members",
      value: (topic) => memberCounts[topic.id] ?? 0,
      sortable: true,
      render: (topic) => memberCounts[topic.id] ?? "—",
    },
    {
      key: "join",
      header: "Joining",
      // A press on the ask is not the row's.
      render: (topic) => (
        <span onPointerDown={own} onClick={own} onKeyDown={own}>
          <AskToJoin topicId={topic.id} inRow />
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">Search topics.</p>
      <DataTable
        label="Topics"
        filterLabel="Search topics"
        rows={topics}
        columns={columns}
        rowKey={(topic) => topic.id}
        filter={filter}
        onFilterChange={onFilterChange}
        loading={loading}
        empty={
          <EmptyState
            title="No topics yet"
            action={
              <Button variant="secondary" onClick={onCreate}>
                <PlusIcon /> Create topic
              </Button>
            }
          >
            Create a topic to start a review.
          </EmptyState>
        }
        onOpen={(topic) =>
          void navigate({ to: "/topics/$topicId/topic-dashboard", params: { topicId: topic.id } })
        }
      />
    </div>
  );
}
