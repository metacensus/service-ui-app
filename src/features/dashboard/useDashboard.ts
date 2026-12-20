import { useQueries, useQuery, queryOptions } from "@tanstack/react-query";
import { propsQuery, topicVotesQuery } from "@/hooks/useProps";
import { memberGetQuery } from "@/features/members";
import { flatTopic, memberTopicsQuery, topicsQuery } from "@/hooks/useTopics";
import { useSelf } from "@/hooks/useGetUserId";
import { get } from "@/lib/indexdb";
import { awaitingVote, recentTopics, type TopicRow } from "./model";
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

  const propLists = useQueries({
    queries: topicList.map((topic) => propsQuery(topic.id)),
  });

  const voteLists = useQueries({
    queries: topicList.map((topic) => topicVotesQuery(topic.id, memberId)),
  });
  const memberships = useQueries({
    queries: topicList.map((topic) => memberGetQuery(topic.id, memberId)),
  });

  const rows: TopicRow[] = topicList.map((topic, i) => {
    const props = propLists[i]?.data;
    const votes = voteLists[i]?.data;
    return {
      id: topic.id,
      name: topic.name,
      awaiting: props && votes ? awaitingVote(props, votes) : undefined,
      joined: memberships[i]?.data?.joined,
    };
  });

  const queries = [self, topics, allTopics, ...propLists, ...voteLists, ...memberships];
  const failed = queries.filter((query) => query.isError);
  const pending = self.isPending || topics.isPending || allTopics.isPending;

  const retry = () => {
    for (const query of failed) void query.refetch();
  };

  const state: DashboardState = failed.length
    ? { kind: "error" }
    : pending
      ? { kind: "loading" }
      : {
          kind: "ready",
          name: self.data?.name,
          rows,
          recent: recentTopics(recent.data, allTopics.data ?? []),
        };
  return { state, retry };
}
