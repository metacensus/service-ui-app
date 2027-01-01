"use client";

import { NoRun, ResultsIndex, useRunSelection } from "@/features/extraction";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { LoadingState, PageHeader } from "@metacensus/library-ui";

const TopicResultsIndex = ({ params: { topicId } }: { params: { topicId: string } }) => {
  const selection = useRunSelection(topicId);
  // As on the review pages, a topic whose runs cannot be read has no run to show.
  const why = selection.isPending ? undefined : selection.data ? selection.data.why : "none";
  return (
    <div>
      <ReviewSubNav topicId={topicId} />
      <LoadingState
        label="Loading the extraction"
        className={why === "none" ? undefined : "mt-6"}
        loading={selection.isPending || selection.isFetching}>
        {!selection.isPending &&
          (why === "none" ? (
            <NoExtraction topicId={topicId} />
          ) : why ? (
            <div className="mb-6">
              <NoRun why={why} />
            </div>
          ) : (
            <div className="mb-6 flex flex-col gap-6">
              <PageHeader
                title="Papers with results"
                description="Open a paper to read its extracted rows and the evidence behind them."
              />
              <ResultsIndex topicId={topicId} />
            </div>
          ))}
      </LoadingState>
    </div>
  );
};

export default TopicResultsIndex;
