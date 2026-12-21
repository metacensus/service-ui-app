import { useTopicMembers } from "@/features/members";
import TopicGroupMembers from "@/components/partials/topics/TopicGroupMembers";
import AnalysisReadiness from "../components/AnalysisReadiness";
import Extraction from "../components/Extraction";
import { useExtraction } from "../data/reads";

/** The topic's latest extraction run, whether it is ready for analysis, and who is in the topic. */
const RunAndMembers = ({ topicId }: { topicId: string }) => {
  const extraction = useExtraction(topicId);
  const { members } = useTopicMembers(topicId);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Extraction topicId={topicId} extraction={extraction} />
        <AnalysisReadiness topicId={topicId} hasRun={extraction.hasRun} mandatory={extraction.summary?.mandatory ?? null} />
      </div>
      <TopicGroupMembers members={members ?? []} />
    </div>
  );
};

export default RunAndMembers;
