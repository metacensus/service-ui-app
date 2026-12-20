"use client";

import { ResultsIndex, RunPicker, useSelectedRun } from "@/features/extraction";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { LoadingState, PageHeader } from "@metacensus/library-ui";

const TopicExtractionIndex = ({ params: { topicId } }: { params: { topicId: string } }) => {
  const run = useSelectedRun(topicId);
  // As on the review pages, a topic whose runs cannot be read has no run to show.
  const noRun = !run.isPending && !run.data;
  if (run.isPending)
    return (
      <div>
        <ReviewSubNav topicId={topicId} />
        <LoadingState label="Loading the extraction" className="mt-6" />
      </div>
    );
  return (
    <div>
      <ReviewSubNav topicId={topicId} />
      {noRun ? (
        <NoExtraction topicId={topicId} />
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

export default TopicExtractionIndex;
