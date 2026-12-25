import { memberCountQuery, topicsQuery } from "@/hooks/useTopics";
import { Button, ErrorState, PageHeader, PlusIcon } from "@metacensus/library-ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { CreateTopicDialog } from "./CreateTopicDialog";
import { TopicList } from "./TopicList";

export function TopicsPage() {
  const topics = useQuery(topicsQuery);
  const ids = (topics.data ?? []).map((topic) => topic.id);
  const memberCounts = useQueries({
    queries: ids.map(memberCountQuery),
    combine: (counts) =>
      Object.fromEntries(
        counts.flatMap((count, i) => (count.data === undefined ? [] : [[ids[i], count.data]]))
      ),
  });
  const navigate = useNavigate();
  const { search = "" } = useSearch({ strict: false }) as { search?: string };
  const setSearch = (next: string) =>
    void navigate({
      to: ".",
      replace: true,
      resetScroll: false,
      search: (prev: Record<string, unknown>) => {
        const { search: _, ...rest } = prev;
        return next === "" ? rest : { ...rest, search: next };
      },
    } as never);
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex flex-col w-full gap-6">
      <PageHeader
        title="Topics"
        actions={
          <Button onClick={() => setCreating(true)}>
            <PlusIcon /> Create topic
          </Button>
        }
      />
      {topics.isError ? (
        <ErrorState onRetry={() => void topics.refetch()}>We couldn't load the topics.</ErrorState>
      ) : (
        <TopicList
          topics={topics.data ?? []}
          memberCounts={memberCounts}
          loading={topics.isPending}
          filter={search}
          onFilterChange={setSearch}
          onCreate={() => setCreating(true)}
        />
      )}
      <CreateTopicDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
