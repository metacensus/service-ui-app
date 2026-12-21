import { evidenceQuestionsQuery } from "@/features/analysis";
import { runsQuery } from "@/features/extraction";
import { useTopicMembers } from "@/features/members";
import { papersQuery } from "@/features/papers";
import { propsQuery, topicVotesQuery } from "@/hooks/useProps";
import { useSelf } from "@/hooks/useGetUserId";
import { useQueries } from "@tanstack/react-query";
import { sinceOf } from "../model/since";
import type { Loaded, RecordKind } from "../model/counts";
import { retryFailed, type Read } from "./read";

/**
 * The topic's records the band, the count row and the activity read, each as its own read, with the reader's `since`
 * once the votes and members it comes from have arrived; each read is shared with the page that owns it.
 */
export const useTopicRecords = (topicId: string) => {
  const self = useSelf();
  const [papers, props, votes, runs, questions] = useQueries({
    queries: [papersQuery(topicId), propsQuery(topicId), topicVotesQuery(topicId), runsQuery(topicId), evidenceQuestionsQuery(topicId)],
  });
  const members = useTopicMembers(topicId);
  const reads: Record<RecordKind, Read> = { papers, props, votes, runs, questions, members };
  const records: Loaded = {
    papers: papers.data,
    props: props.data,
    votes: votes.data,
    runs: runs.data,
    questions: questions.data,
    members: members.data,
  };
  const userId = self.data?.id;
  return {
    records,
    userId,
    since: votes.data && members.data && !self.isPending ? sinceOf(userId, votes.data, members.data) : null,
    /** Each read's state, to tell a count that is waiting from one that failed. */
    reads,
    /** Asks again for the failed reads among `kinds`. */
    retry: (kinds: readonly RecordKind[]) => retryFailed(kinds.map((kind) => reads[kind])),
  };
};
