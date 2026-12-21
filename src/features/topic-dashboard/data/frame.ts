import { evidenceQuestionsQuery } from "@/features/analysis";
import { runsQuery } from "@/features/extraction";
import { useTopicMembers } from "@/features/members";
import { papersQuery } from "@/features/papers";
import { propsQuery, topicVotesQuery } from "@/hooks/useProps";
import { useSelf } from "@/hooks/useGetUserId";
import { useQueries } from "@tanstack/react-query";
import { sinceOf } from "../model/since";
import type { TopicRecords } from "../model/counts";

/** The topic's records the band and the count row read, with the reader's `since`; each read is shared with the page that owns it. */
export const useTopicRecords = (topicId: string) => {
  const self = useSelf();
  const reads = useQueries({
    queries: [papersQuery(topicId), propsQuery(topicId), topicVotesQuery(topicId), runsQuery(topicId), evidenceQuestionsQuery(topicId)],
  });
  const members = useTopicMembers(topicId);
  const [papers, props, votes, runs, questions] = reads;
  const all = [...reads, members];
  const records: TopicRecords | null =
    papers.data && props.data && votes.data && runs.data && questions.data && members.data
      ? { papers: papers.data, props: props.data, votes: votes.data, runs: runs.data, questions: questions.data, members: members.data }
      : null;
  const userId = self.data?.id;
  return {
    records,
    userId,
    since: records && !self.isPending ? sinceOf(userId, records.votes, records.members) : null,
    isPending: self.isPending || all.some((read) => read.isPending),
    isError: all.some((read) => read.isError),
    refetch: async () => {
      await Promise.all(all.filter((read) => read.isError).map((read) => read.refetch()));
    },
  };
};
