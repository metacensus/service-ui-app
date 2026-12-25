"use client";

import DataModeShell from "@/features/reviewer-workspace/components/DataModeShell";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { NoRun, RunName, RunPicker, useRunSelection } from "@/features/extraction";
import { LoadingState } from "@metacensus/library-ui";
import {
  parseDataMode,
  resolveDataMode,
  readLastDataMode,
} from "@/features/reviewer-workspace/model/dataMode";
import { useLocation } from "@tanstack/react-router";

interface Props {
  params: { topicId: string };
}

const TopicReviewData = ({ params }: Props) => {
  const searchParams = new URLSearchParams(useLocation({ select: (location) => location.searchStr }));
  const mode = resolveDataMode(
    parseDataMode(searchParams.get("mode")),
    readLastDataMode(localStorage)
  );

  const selection = useRunSelection(params.topicId);
  const runId = selection.data?.run?.id;
  // As on the results pages, a topic whose runs cannot be read has no run to show.
  const why = selection.data?.why ?? "none";

  return (
    <div>
      <ReviewSubNav topicId={params.topicId} dataMode={mode} />
      <RunName topicId={params.topicId} />
      {selection.isPending ? (
        <LoadingState label="Loading the run" className="mt-6" />
      ) : runId ? (
        <DataModeShell topicId={params.topicId} runId={runId} mode={mode} />
      ) : why === "none" ? (
        <NoExtraction topicId={params.topicId} />
      ) : (
        <div className="mt-6 flex flex-col gap-6">
          <RunPicker topicId={params.topicId} />
          <NoRun why={why} />
        </div>
      )}
    </div>
  );
};

export default TopicReviewData;
