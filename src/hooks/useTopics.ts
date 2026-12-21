import { apiClient } from "@/lib/apiClient";
import { queryOptions, useQuery } from "@tanstack/react-query";
import type { Member, TopicRecord, TopicSigned } from "@metacensus/library-api";

/** A topic as the pages read it: its fields beside its id, with none once it is removed. */
export const flatTopic = (topic: TopicSigned): TopicRecord => ({
  name: "",
  description: "",
  ...topic.content,
  id: topic.id,
  recorded: topic.recorded,
  authorId: topic.authorId,
  ...(topic.removal && { removal: topic.removal }),
});

const flatTopics = (topics: TopicSigned[]) => topics.map(flatTopic);

/** Every topic as signed: the one read the list, the dashboard and the pickers project from. */
export const topicsQuery = queryOptions({
  queryKey: ["topics"],
  queryFn: (): Promise<TopicSigned[]> => apiClient.listTopicsSigned({}),
});

/** The topics `memberId` belongs to, as signed. */
export const memberTopicsQuery = (memberId: string | undefined) =>
  queryOptions({
    queryKey: ["topics", "member", memberId],
    queryFn: (): Promise<TopicSigned[]> => apiClient.listTopicsSigned({ memberId }),
    enabled: !!memberId,
  });

export const useTopics = () => useQuery({ ...topicsQuery, select: flatTopics });

/** One topic as signed: the one read of it, whose projections are `useTopic` and the mark's record. */
export const topicQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["topic", topicId],
    queryFn: (): Promise<TopicSigned> => apiClient.getTopicSigned({ topicId }),
  });

export const useTopic = (topicId: string) => useQuery({ ...topicQuery(topicId), select: flatTopic });

export const useTopicSigned = (topicId: string) => useQuery(topicQuery(topicId));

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

export const useMembers = (topicId: string) =>
  useQuery(membersQuery(topicId));

/** Under `membersQuery`'s key, so invalidating a topic's members recounts them. */
export const memberCountQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["members", topicId, "count"],
    queryFn: async (): Promise<number> =>
      (await apiClient.listMembers({ topicId })).length,
  });
