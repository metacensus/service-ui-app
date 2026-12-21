"use client";

import DataModeShell from "@/features/reviewer-workspace/components/DataModeShell";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { RunName, useSelectedRun } from "@/features/extraction";
import { LoadingState } from "@metacensus/library-ui";
import { useSearchParams } from "@/lib/next-navigation-compat";
import {
  parseDataMode,
  resolveDataMode,
  readLastDataMode,
} from "@/features/reviewer-workspace/model/dataMode";

interface Props {
  params: { topicId: string };
}

const TopicReviewData = ({ params }: Props) => {
  const searchParams = useSearchParams();
  const mode = resolveDataMode(
    parseDataMode(searchParams.get("mode")),
    readLastDataMode(localStorage)
  );

  const run = useSelectedRun(params.topicId);
  const runId = run.data?.id;

  return (
    <div>
      <ReviewSubNav topicId={params.topicId} dataMode={mode} />
      <RunName topicId={params.topicId} />
      {run.isPending ? (
        <LoadingState label="Loading the run" className="mt-6" />
      ) : runId ? (
        <DataModeShell topicId={params.topicId} runId={runId} mode={mode} />
      ) : (
        <NoExtraction topicId={params.topicId} />
      )}
    </div>
  );
};

export default TopicReviewData;
