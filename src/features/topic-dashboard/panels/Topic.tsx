import CreateMetaAnalysisQuestion from "@/components/forms/CreateMetaAnalysisQuestion/CreateMetaAnalysisQuestion";
import CreateProtocol from "@/components/forms/CreateProtocol/CreateProtocol";
import EditProtocol from "@/components/forms/EditProtocol/EditProtocol";
import TopicProtocolView from "@/components/partials/topics/TopicProtocolView";
import { useProtocol } from "@/features/protocol";
import { useProps, useVotes } from "@/hooks/useProps";
import { useTopic } from "@/hooks/useTopics";
import { memberListQuery } from "@/features/members/queries";
import { Drawer } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import Protocol from "../components/Protocol";
import Question from "../components/Question";
import { questionOf } from "../model";
import { useMember } from "./useMember";

type Form = "question" | "createProtocol" | "viewProtocol" | "editProtocol";

/** The topic's scientific question and its protocol, and the drawers that propose and edit them. */
const Topic = ({ topicId }: { topicId: string }) => {
  const { userId, member } = useMember(topicId);
  const topic = useTopic(topicId).data;
  const propsQuery = useProps(topicId);
  const votesQuery = useVotes(topicId, questionOf(propsQuery.data ?? [])?.id);
  const membersQuery = useQuery(memberListQuery(topicId));
  const protocolQuery = useProtocol(topicId);
  const protocol = protocolQuery.data;
  const [form, setForm] = useState<Form | null>(null);
  const close = () => setForm(null);
  const forTopic = topic ? ` for ${topic.name}` : "";

  const forms: Record<Form, { title: string; body: () => ReactNode }> = {
    question: {
      title: `Propose a scientific question${forTopic}`,
      body: () => <CreateMetaAnalysisQuestion topicId={topicId} setDrawerOpen={close} />,
    },
    createProtocol: {
      title: `Create protocol${forTopic}`,
      body: () => <CreateProtocol topicId={topicId} setDrawerOpen={close} />,
    },
    viewProtocol: { title: `Protocol${forTopic}`, body: () => <TopicProtocolView topicId={topicId} /> },
    editProtocol: {
      title: `Edit protocol${forTopic}`,
      body: () => protocol && <EditProtocol topicId={topicId} setDrawerOpen={close} />,
    },
  };

  return (
    <div className="flex flex-col gap-4">
      <Question
        topicId={topicId}
        userId={userId}
        member={member}
        propsQuery={propsQuery}
        votesQuery={votesQuery}
        membersQuery={membersQuery}
        onPropose={() => setForm("question")}
      />
      <Protocol
        protocolQuery={protocolQuery}
        onCreate={() => setForm("createProtocol")}
        onView={() => setForm("viewProtocol")}
        onEdit={() => setForm("editProtocol")}
        member={member}
      />
      <Drawer open={form !== null} onClose={close} title={form ? forms[form].title : ""}>
        {form && forms[form].body()}
      </Drawer>
    </div>
  );
};

export default Topic;
