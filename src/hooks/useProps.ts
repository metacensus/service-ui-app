import { apiClient } from "@/lib/apiClient";
import { queryOptions, useQuery } from "@tanstack/react-query";

export const propsQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["props", topicId],
    queryFn: () => apiClient.listPropsSigned({ topicId }),
  });

export const useProps = (topicId: string) => useQuery(propsQuery(topicId));

/** One topic's votes in one read, or one user's when `userId` is set. */
export const topicVotesQuery = (topicId: string, userId?: string) =>
  queryOptions({
    queryKey: ["votes", topicId, "topic", userId ?? "all"],
    queryFn: () => apiClient.listTopicVotesSigned({ topicId, userId }),
  });

export const useTopicVotes = (topicId: string) => useQuery(topicVotesQuery(topicId));

/** Prefix of every vote read of a topic, so one invalidation refreshes them all. */
export const topicVotesKey = (topicId: string) => ["votes", topicId] as const;

export const voteKey = (topicId: string, propId: string | undefined) =>
  ["votes", topicId, propId] as const;

export const useVotes = (topicId: string, propId: string | undefined) =>
  useQuery({
    queryKey: voteKey(topicId, propId),
    queryFn: () => apiClient.listVotesSigned({ topicId, propId: propId! }),
    enabled: !!propId,
  });
