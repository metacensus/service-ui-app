"use client";

import { useRouterLink } from "@/lib/routerLink";
import { ResultsPager, RunResults, resultsIndexPath, resultsPaperQuery, useRunParam, useSortParam } from "@/features/extraction";
import { PaperLink } from "@/features/papers";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { ApiError } from "@metacensus/library-api";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";

const TopicResults = ({
  params: { topicId, paperId },
}: {
  params: { topicId: string; paperId: string };
}) => {
  const link = useRouterLink();
  const runParam = useRunParam();
  const sortParam = useSortParam();
  const { data, error, isPending, isFetching, refetch } = useQuery(resultsPaperQuery(topicId, paperId));

  const body = () => {
    if (error instanceof ApiError && error.status === 404)
      return <EmptyState title="Paper not found">This topic has no such paper.</EmptyState>;
    if (error) return <ErrorState onRetry={() => void refetch()}>The paper could not be loaded.</ErrorState>;
    return (
      <LoadingState label="Loading the paper" loading={isPending || isFetching}>
        {data && (
          <div className="flex flex-col gap-6">
            <PageHeader
              title={<PaperLink topicId={topicId} paperId={paperId} />}
              breadcrumb={[{ label: "All papers with results", ...link(resultsIndexPath(topicId, runParam, sortParam)) }]}
            />
            <ResultsPager topicId={topicId} paperId={paperId} />
            <RunResults topicId={topicId} paperId={paperId} paperTitle={data.title} />
          </div>
        )}
      </LoadingState>
    );
  };

  return (
    <div>
      <ReviewSubNav topicId={topicId} />
      <div className="my-6 flex flex-col gap-6">{body()}</div>
    </div>
  );
};

export default TopicResults;
