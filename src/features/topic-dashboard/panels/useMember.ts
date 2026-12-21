import { isMember, useTopicMembers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";

/** Whether the reader is a member of the topic; the reads are shared with every panel that asks. */
export function useMember(topicId: string) {
  const userId = useSelf().data?.id;
  const { members } = useTopicMembers(topicId);
  return { userId, member: userId !== undefined && isMember(members ?? [], userId) };
}
