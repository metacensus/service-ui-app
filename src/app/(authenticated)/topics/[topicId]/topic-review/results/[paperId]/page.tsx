"use client";

import { apiClient } from "@/lib/apiClient";
import { useRouterLink } from "@/lib/routerLink";
import { ResultsPager, RunPicker, RunResults, resultsIndexPath, useRunParam, useSortParam } from "@/features/extraction";
import { PaperLink } from "@/features/papers";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { ApiError } from "@metacensus/library-api";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";

const TopicExtraction = ({
  params: { topicId, paperId },
}: {
  params: { topicId: string; paperId: string };
}) => {
  const link = useRouterLink();
  const runParam = useRunParam();
  const sortParam = useSortParam();
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["extraction-paper", topicId, paperId],
    queryFn: async () => {
      const paper = await apiClient.unsigned.getPaper({ topicId, paperId });
      return apiClient.unsigned.getPublication({ publicationId: paper.publicationId });
    },
  });

  const body = () => {
    if (isPending) return <LoadingState label="Loading the paper" />;
    if (error instanceof ApiError && error.status === 404)
      return <EmptyState title="Paper not found">This topic has no such paper.</EmptyState>;
    if (error) return <ErrorState onRetry={() => void refetch()}>The paper could not be loaded.</ErrorState>;
    return (
      <>
        <PageHeader
          title={<PaperLink topicId={topicId} paperId={paperId} />}
          breadcrumb={[{ label: "All papers with results", ...link(resultsIndexPath(topicId, runParam, sortParam)) }]}
          actions={<RunPicker topicId={topicId} />}
        />
        <ResultsPager topicId={topicId} paperId={paperId} />
        <RunResults topicId={topicId} paperId={paperId} paperTitle={data.title} />
      </>
    );
  };

  return (
    <div>
      <ReviewSubNav topicId={topicId} />
      <div className="my-6 flex flex-col gap-6">{body()}</div>
    </div>
  );
};

export default TopicExtraction;
