import { taggedName } from "@/lib/accountTag";
import { apiClient } from "@/lib/apiClient";
import type { Member, PropSigned, UserRecord, VoteSigned } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

export const usersQuery = () =>
  queryOptions({
    queryKey: ["users"],
    queryFn: () => apiClient.listUsers({}),
  });

export const userQuery = (userId: string) =>
  queryOptions({
    queryKey: ["user", userId],
    queryFn: () => apiClient.getUser({ userId }),
  });

export const memberListQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["member-list", topicId],
    queryFn: () => apiClient.listMembers({ topicId }),
  });

/** When `userId` joined the topic. */
export const memberGetQuery = (topicId: string, userId: string | undefined) =>
  queryOptions({
    queryKey: ["member-get", topicId, userId],
    queryFn: () => apiClient.getMember({ topicId, userId: userId! }),
    enabled: !!userId,
  });

export const isMember = (members: readonly Member[], userId: string): boolean =>
  members.some((member) => member.id === userId);

export type TopicMember = Member & { user?: UserRecord; userPending?: boolean };

export type Contributor = Member & { member: boolean };

/** The topic's members, then each other author of its standing props and votes, once each. */
export const contributors = (
  members: readonly Member[],
  props: readonly PropSigned[],
  votes: readonly VoteSigned[]
): Contributor[] => {
  const others = new Set(
    [
      ...props.filter((prop) => !prop.removal).map((prop) => prop.authorId),
      ...votes.filter((vote) => !vote.removal).map((vote) => vote.content?.userId),
    ].filter((id): id is string => !!id && !isMember(members, id))
  );
  return [
    ...members.map((member) => ({ ...member, member: true })),
    ...[...others].map((id) => ({ id, member: false })),
  ];
};

/** A person whose user is still loading or failed stays in the list, without a user. */
export const joinMembers = <M extends Member>(
  members: readonly M[],
  users: readonly { data?: UserRecord; isPending?: boolean }[]
): (M & TopicMember)[] =>
  members.map((member, i) => ({
    ...member,
    user: users[i]?.data,
    userPending: users[i]?.isPending,
  }));

export const memberName = (member: TopicMember): string =>
  !member.user?.name && member.userPending ? "Loading…" : taggedName(member.user?.name ?? "", member.id);
