import CreateMetaAnalysisQuestion from "@/components/forms/CreateMetaAnalysisQuestion/CreateMetaAnalysisQuestion";
import CreatePaper from "@/components/forms/CreatePaper/CreatePaper";
import { BulkImportPapers } from "@/components/forms/CreateProtocol/BulkImportPapers";
import CreateProtocol from "@/components/forms/CreateProtocol/CreateProtocol";
import EditProtocol from "@/components/forms/EditProtocol/EditProtocol";
import TopicTabHeading from "@/components/partials/TopicTabHeading";
import TopicGroupMembers from "@/components/partials/topics/TopicGroupMembers";
import TopicProtocolView from "@/components/partials/topics/TopicProtocolView";
import { useProtocol } from "@/features/protocol";
import { isMember, memberName, useTopicMembers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { papersQuery, screeningQuery } from "@/features/papers";
import { topicVotesQuery, useProps, useVotes } from "@/hooks/useProps";
import { useTopic } from "@/hooks/useTopics";
import { Drawer } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import ActionItems from "./components/ActionItems";
import AnalysisReadiness from "./components/AnalysisReadiness";
import Extraction from "./components/Extraction";
import Papers from "./components/Papers";
import Protocol from "./components/Protocol";
import Question from "./components/Question";
import Statements from "./components/Statements";
import { useExtraction } from "./data/reads";
import { questionOf } from "./model";

type Form = "question" | "createProtocol" | "viewProtocol" | "editProtocol" | "bulkImport" | "submitPaper";

/** A topic's dashboard: what the user can act on first, then each stage of the work. */
const TopicDashboard = ({ topicId }: { topicId: string }) => {
  const self = useSelf();
  const userId = self.data?.id;
  const topicQuery = useTopic(topicId);
  const propsQuery = useProps(topicId);
  const votesQuery = useVotes(topicId, questionOf(propsQuery.data ?? [])?.id);
  const membersQuery = useTopicMembers(topicId);
  const { members } = membersQuery;
  const protocolQuery = useProtocol(topicId);
  const papers = useQuery(papersQuery(topicId));
  const screening = useQuery(screeningQuery(topicId));
  const myVotes = useQuery({ ...topicVotesQuery(topicId, userId), enabled: userId !== undefined });
  const extraction = useExtraction(topicId);

  const [form, setForm] = useState<Form | null>(null);
  const close = () => setForm(null);
  const protocol = protocolQuery.data;
  const member = userId !== undefined && isMember(members ?? [], userId);
  const forTopic = topicQuery.data ? ` for ${topicQuery.data.name}` : "";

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
    bulkImport: { title: `Import from PubMed${forTopic}`, body: () => <BulkImportPapers topicId={topicId} onSuccess={close} /> },
    submitPaper: { title: `Add a paper${forTopic}`, body: () => <CreatePaper topicId={topicId} setDrawerOpen={close} /> },
  };

  return (
    <div className="mt-6 flex w-full flex-col gap-4">
      <TopicTabHeading>Dashboard</TopicTabHeading>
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
      <Question
        topicId={topicId}
        userId={userId}
        member={member}
        propsQuery={propsQuery}
        votesQuery={votesQuery}
        onPropose={() => setForm("question")}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Protocol
          protocolQuery={protocolQuery}
          onCreate={() => setForm("createProtocol")}
          onView={() => setForm("viewProtocol")}
          onEdit={() => setForm("editProtocol")}
          member={member}
        />
        <Papers
          papersQuery={papers}
          screeningQuery={screening}
          onBulkImport={() => setForm("bulkImport")}
          onSubmit={() => setForm("submitPaper")}
          member={member}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Extraction topicId={topicId} extraction={extraction} />
        <AnalysisReadiness topicId={topicId} hasRun={extraction.hasRun} mandatory={extraction.summary?.mandatory ?? null} />
        <Statements topicId={topicId} propsQuery={propsQuery} />
      </div>
      <TopicGroupMembers members={(members ?? []).map((m) => ({ id: m.id, name: m.user?.name ?? "", label: memberName(m) }))} />

      <Drawer open={form !== null} onClose={close} title={form ? forms[form].title : ""}>
        {form && forms[form].body()}
      </Drawer>
    </div>
  );
};

export default TopicDashboard;
