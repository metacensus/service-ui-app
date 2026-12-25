"use client";

import { NoRun, ResultsIndex, RunPicker, useRunSelection } from "@/features/extraction";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { LoadingState, PageHeader } from "@metacensus/library-ui";

const TopicResultsIndex = ({ params: { topicId } }: { params: { topicId: string } }) => {
  const selection = useRunSelection(topicId);
  // As on the review pages, a topic whose runs cannot be read has no run to show.
  const why = selection.isPending ? undefined : selection.data ? selection.data.why : "none";
  if (selection.isPending)
    return (
      <div>
        <ReviewSubNav topicId={topicId} />
        <LoadingState label="Loading the extraction" className="mt-6" />
      </div>
    );
  return (
    <div>
      <ReviewSubNav topicId={topicId} />
      {why === "none" ? (
        <NoExtraction topicId={topicId} />
      ) : why ? (
        <div className="my-6 flex flex-col gap-6">
          <PageHeader title="Papers with results" actions={<RunPicker topicId={topicId} />} />
          <NoRun why={why} />
        </div>
      ) : (
        <div className="my-6 flex flex-col gap-6">
          <PageHeader
            title="Papers with results"
            description="Open a paper to read its extracted rows and the evidence behind them."
            actions={<RunPicker topicId={topicId} />}
          />
          <ResultsIndex topicId={topicId} />
        </div>
      )}
    </div>
  );
};

export default TopicResultsIndex;
