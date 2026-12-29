import { apiClient } from "@/lib/apiClient";
import type { Member, TopicSigned } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

export const selfQuery = queryOptions({
  queryKey: ["user-self"],
  queryFn: () => apiClient.getSelf({}),
  refetchInterval: 20000,
});

export const propsQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["props", topicId],
    queryFn: () => apiClient.listPropsSigned({ topicId }),
  });

export const topicVotesQuery = (topicId: string, userId?: string) =>
  queryOptions({
    queryKey: ["votes", topicId, "topic", userId ?? "all"],
    queryFn: () => apiClient.listTopicVotesSigned({ topicId, userId }),
  });

/** Prefix of every vote read of a topic, so one invalidation refreshes them all. */
export const topicVotesKey = (topicId: string) => ["votes", topicId] as const;

export const propVotesQuery = (topicId: string, propId: string | undefined) =>
  queryOptions({
    queryKey: ["votes", topicId, propId],
    queryFn: () => apiClient.listVotesSigned({ topicId, propId: propId! }),
    enabled: !!propId,
  });

export const topicsQuery = queryOptions({
  queryKey: ["topics"],
  queryFn: (): Promise<TopicSigned[]> => apiClient.listTopicsSigned({}),
});

export const memberTopicsQuery = (memberId: string | undefined) =>
  queryOptions({
    queryKey: ["topics", "member", memberId],
    queryFn: (): Promise<TopicSigned[]> => apiClient.listTopicsSigned({ memberId }),
    enabled: !!memberId,
  });

export const topicQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["topic", topicId],
    queryFn: (): Promise<TopicSigned> => apiClient.getTopicSigned({ topicId }),
  });

export type NamedMember = Member & { name: string };

export const membersQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["members", topicId],
    queryFn: async (): Promise<NamedMember[]> => {
      const members = await apiClient.listMembers({ topicId });
      return Promise.all(
        members.map(async (member) => ({
          ...member,
          name: (await apiClient.getUser({ userId: member.id })).name,
        }))
      );
    },
  });

/** Under `membersQuery`'s key, so invalidating a topic's members recounts them. */
export const memberCountQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["members", topicId, "count"],
    queryFn: async (): Promise<number> =>
      (await apiClient.listMembers({ topicId })).length,
  });
