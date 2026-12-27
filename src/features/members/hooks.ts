import { useSelf } from "@/hooks/useGetUserId";
import { useProps, useTopicVotes } from "@/hooks/useProps";
import { useQueries, useQuery } from "@tanstack/react-query";
import { pendingAdmissions } from "./admissions";
import type { Member } from "@metacensus/library-api";
import { contributors, isMember, joinMembers, memberListQuery, userQuery, usersQuery } from "./queries";

export const useUsers = () => useQuery(usersQuery());

/** Each person joined to its user. Every `GetUser` is its own query and fails alone. */
const useJoined = <M extends Member>(people: readonly M[] | undefined) => {
  const users = useQueries({ queries: (people ?? []).map((person) => userQuery(person.id)) });
  return people && joinMembers(people, users);
};

/** A topic's members, each joined to its user; `isPending` and `isError` speak for the member list. */
export const useTopicMembers = (topicId: string) => {
  const list = useQuery(memberListQuery(topicId));
  return { ...list, members: useJoined(list.data) };
};

/** `isPending` and `isError` speak for the three reads the contributors are drawn from. */
export const useContributors = (topicId: string) => {
  const list = useQuery(memberListQuery(topicId));
  const props = useProps(topicId);
  const votes = useTopicVotes(topicId);
  const people = list.data && props.data && votes.data ? contributors(list.data, props.data, votes.data) : undefined;
  const reads = [list, props, votes];
  return {
    contributors: useJoined(people),
    isPending: reads.some((read) => read.isPending),
    isError: reads.some((read) => read.isError),
    refetch: () => void Promise.all(reads.map((read) => read.refetch())),
  };
};

/** Where the caller stands with a topic: a member, asking to join, or neither. */
export type Standing = "member" | "asking" | "outside";

/**
 * A topic's pending admissions and members, and where the caller stands. All
 * three wait on the topic's props and members, and the caller.
 */
export const useAdmissions = (topicId: string) => {
  const props = useProps(topicId);
  const members = useQuery(memberListQuery(topicId));
  const caller = useSelf();
  const self = caller.data?.id;
  const pending = props.data && members.data && pendingAdmissions(props.data, members.data);
  const standing: Standing | undefined =
    !self || !pending
      ? undefined
      : isMember(members.data ?? [], self)
        ? "member"
        : pending.some((admission) => admission.content.target.userId === self)
          ? "asking"
          : "outside";
  return {
    pending,
    members: members.data,
    isPending: props.isPending || members.isPending,
    isError: props.isError || members.isError || caller.isError,
    refetch: () => void Promise.all([props.refetch(), members.refetch(), caller.refetch()]),
    self,
    standing,
  };
};
