import { useQueries, useQuery, queryOptions } from "@tanstack/react-query";
import { propsQuery, topicVotesQuery } from "@/hooks/useProps";
import { memberGetQuery } from "@/features/members";
import { papersQuery, screeningQuery } from "@/features/papers";
import { flatTopic, memberTopicsQuery, topicsQuery } from "@/hooks/useTopics";
import { useSelf } from "@/hooks/useGetUserId";
import { get } from "@/lib/indexdb";
import { openOf, recentTopics, type TopicRow } from "./model";
import type { DashboardState } from "./DashboardView";

const recentQuery = queryOptions({
  queryKey: ["recently-viewed-topics"],
  queryFn: async () => (await get<string[]>("recentlyViewedTopics")) ?? [],
});

export function useDashboard(): { state: DashboardState; retry: () => void } {
  const self = useSelf();
  const memberId = self.data?.id;
  const topics = useQuery({ ...memberTopicsQuery(memberId), select: (items) => items.map(flatTopic) });
  const allTopics = useQuery({ ...topicsQuery, select: (items) => items.map(flatTopic) });
  const recent = useQuery(recentQuery);
  const topicList = topics.data ?? [];

  // Under the topic dashboard's own keys, so opening a topic from here finds them cached.
  const propLists = useQueries({ queries: topicList.map((topic) => propsQuery(topic.id)) });
  const voteLists = useQueries({ queries: topicList.map((topic) => topicVotesQuery(topic.id, memberId)) });
  const paperLists = useQueries({ queries: topicList.map((topic) => papersQuery(topic.id)) });
  const screeningLists = useQueries({ queries: topicList.map((topic) => screeningQuery(topic.id)) });
  const memberships = useQueries({ queries: topicList.map((topic) => memberGetQuery(topic.id, memberId)) });

  const rows: TopicRow[] = topicList.map((topic, i) => ({
    id: topic.id,
    name: topic.name,
    joined: memberships[i]?.data?.joined,
  }));

  const open = topicList
    .map((topic, i) =>
      openOf(topic, {
        props: propLists[i]!,
        myVotes: voteLists[i]!,
        papers: paperLists[i]!,
        screening: screeningLists[i]!,
      }),
    )
    .sort((a, b) => a.topic.name.localeCompare(b.topic.name));

  const failed = [self, topics, allTopics, ...memberships].filter((query) => query.isError);
  const pending = self.isPending || topics.isPending || allTopics.isPending;

  const retry = () => {
    for (const query of failed) void query.refetch();
  };
  const retryOpen = () => {
    for (const topic of open) topic.retry();
  };

  const state: DashboardState = failed.length
    ? { kind: "error" }
    : pending
      ? { kind: "loading" }
      : {
          kind: "ready",
          name: self.data?.name,
          rows,
          open,
          retryOpen,
          recent: recentTopics(recent.data, allTopics.data ?? []),
        };
  return { state, retry };
}
