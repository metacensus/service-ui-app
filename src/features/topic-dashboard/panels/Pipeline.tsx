import CreatePaper from "@/components/forms/CreatePaper/CreatePaper";
import { BulkImportPapers } from "@/components/forms/CreateProtocol/BulkImportPapers";
import { papersQuery, screeningQuery } from "@/features/papers";
import { useTopic } from "@/hooks/useTopics";
import { Drawer } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import Papers from "../components/Papers";
import { useMember } from "./useMember";

type Form = "bulkImport" | "submitPaper";

/** Where the topic's papers stand, and how a member adds more. */
const Pipeline = ({ topicId }: { topicId: string }) => {
  const { member } = useMember(topicId);
  const papers = useQuery(papersQuery(topicId));
  const screening = useQuery(screeningQuery(topicId));
  const topic = useTopic(topicId).data;
  const [form, setForm] = useState<Form | null>(null);
  const close = () => setForm(null);
  const forTopic = topic ? ` for ${topic.name}` : "";

  return (
    <>
      <Papers
        papersQuery={papers}
        screeningQuery={screening}
        onBulkImport={() => setForm("bulkImport")}
        onSubmit={() => setForm("submitPaper")}
        member={member}
      />
      <Drawer open={form !== null} onClose={close} title={form === "bulkImport" ? `Import from PubMed${forTopic}` : `Add a paper${forTopic}`}>
        {form === "bulkImport" && <BulkImportPapers topicId={topicId} onSuccess={close} />}
        {form === "submitPaper" && <CreatePaper topicId={topicId} setDrawerOpen={close} />}
      </Drawer>
    </>
  );
};

export default Pipeline;
