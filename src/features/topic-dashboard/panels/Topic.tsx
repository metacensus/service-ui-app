import ProposeQuestion from "@/components/forms/ProposeQuestion/ProposeQuestion";
import { useProtocol } from "@/features/protocol";
import { useProps, useVotes } from "@/hooks/useProps";
import { useTopic } from "@/hooks/useTopics";
import { memberListQuery } from "@/features/members/queries";
import { Dialog } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import Protocol from "../components/Protocol";
import Question from "../components/Question";
import { questionOf } from "@/lib/topicQuestion";
import { useMember } from "./useMember";

/** The topic's scientific question and its protocol, and the drawer that proposes a question. */
const Topic = ({ topicId }: { topicId: string }) => {
  const { userId, member } = useMember(topicId);
  const topic = useTopic(topicId).data;
  const propsQuery = useProps(topicId);
  const votesQuery = useVotes(topicId, questionOf(propsQuery.data ?? [])?.id);
  const membersQuery = useQuery(memberListQuery(topicId));
  const protocolQuery = useProtocol(topicId);
  const [proposing, setProposing] = useState(false);
  const close = () => setProposing(false);

  return (
    <div className="flex flex-col gap-4">
      <Question
        topicId={topicId}
        userId={userId}
        member={member}
        propsQuery={propsQuery}
        votesQuery={votesQuery}
        membersQuery={membersQuery}
        onPropose={() => setProposing(true)}
      />
      <Protocol topicId={topicId} protocolQuery={protocolQuery} member={member} />
      <Dialog
        side="end"
        open={proposing}
        onClose={close}
        title={`Propose a scientific question${topic ? ` for ${topic.name}` : ""}`}
      >
        {proposing && <ProposeQuestion topicId={topicId} setDrawerOpen={close} />}
      </Dialog>
    </div>
  );
};

export default Topic;
