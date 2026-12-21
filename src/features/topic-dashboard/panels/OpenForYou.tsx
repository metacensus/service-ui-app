import { useTopicMembers } from "@/features/members";
import { papersQuery, screeningQuery } from "@/features/papers";
import { useSelf } from "@/hooks/useGetUserId";
import { topicVotesQuery, useProps } from "@/hooks/useProps";
import { useQuery } from "@tanstack/react-query";
import ActionItems from "../components/ActionItems";
import { useExtraction } from "../data/reads";

/** What waits on the reader in this topic. */
const OpenForYou = ({ topicId }: { topicId: string }) => {
  const self = useSelf();
  const userId = self.data?.id;
  const membersQuery = useTopicMembers(topicId);
  const propsQuery = useProps(topicId);
  const papers = useQuery(papersQuery(topicId));
  const screening = useQuery(screeningQuery(topicId));
  const myVotes = useQuery({ ...topicVotesQuery(topicId, userId), enabled: userId !== undefined });
  const extraction = useExtraction(topicId);

  return (
    <ActionItems
      topicId={topicId}
      selfQuery={self}
      membersQuery={membersQuery}
      propsQuery={propsQuery}
      myVotesQuery={myVotes}
      papersQuery={papers}
      screeningQuery={screening}
      extraction={extraction}
    />
  );
};

export default OpenForYou;
