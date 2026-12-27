"use client";

import { useMemo, type ReactNode } from "react";
import { Button } from "@metacensus/library-ui";
import { useRouterLink } from "@/lib/routerLink";
import { Skeleton } from "@/components/ui/skeleton";
import {
  parseReviewOrigin,
  reviewBackHref,
  reviewBackLabel,
} from "@/features/reviewer-workspace/model/returnContext";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import ReviewTaskView from "@/features/reviewer-workspace/components/ReviewTaskView";
import { useTopicPapers } from "@/features/papers";
import { NoRun, useRunParam, useRunSelection, useRunTerms } from "@/features/extraction";
import { isListed, reviewTaskRows } from "@/features/reviewer-workspace/model/reviewTasks";
import {
  useReviewIndex,
  useReviewTasksDocument,
} from "@/features/reviewer-workspace/hooks/useReviewIndex";
import { useReviewScope } from "@/features/reviewer-workspace/hooks/useReviewScope";
import { useReviewState } from "@/features/reviewer-workspace/hooks/useReviewState";
import { useReviewSessionFlag } from "@/features/reviewer-workspace/hooks/useSessionValue";
import { useLocation } from "@tanstack/react-router";

interface Props {
  params: { topicId: string; unitId: string };
}

const TopicReviewUnit = ({ params }: Props) => {
  const { topicId, unitId: taskId } = params;
  const base = `/topics/${topicId}/topic-review`;
  const searchParams = new URLSearchParams(useLocation({ select: (location) => location.searchStr }));
  const origin = parseReviewOrigin(searchParams.get("from"), searchParams);
  const runParam = useRunParam();
  const backHref = reviewBackHref(base, origin, runParam);
  const backLabel = reviewBackLabel(origin);
  const backLink = useRouterLink()(backHref);

  const { name } = useTopicPapers(topicId);
  const selection = useRunSelection(topicId);
  const runId = selection.data?.run?.id ?? null;
  const { terms, isPending: termsPending } = useRunTerms(topicId, selection.data?.run);
  const { query: indexQuery, index, tasks } = useReviewIndex(topicId, runId, terms);
  const approved = useReviewScope(topicId, runId, index);
  const { scope } = approved;
  const [showCandidates] = useReviewSessionFlag("showCandidates");
  const {
    judgments,
    judgmentsStatus,
    readOnly,
    userId,
    decide,
    nameOf,
    comments,
    reviewerName,
    storageMode,
    addComment,
  } = useReviewState(topicId, runId);

  const task = useMemo(() => tasks?.find((t) => t.id === taskId) ?? null, [tasks, taskId]);
  const inScope = task && scope?.paperIds.includes(task.paperId) ? task : null;
  const docQuery = useReviewTasksDocument(topicId, runId, inScope?.paperId ?? null);
  const detail = useMemo(
    () => docQuery.data?.tasks.find((t) => t.id === taskId) ?? null,
    [docQuery.data, taskId]
  );
  const queue = useMemo(
    () =>
      tasks && scope
        ? reviewTaskRows(
            tasks.filter((t) => t.id === taskId || isListed(t, showCandidates)),
            scope,
            judgments
          )
        : [],
    [tasks, scope, taskId, showCandidates, judgments]
  );

  const frame = (children: ReactNode, { back = true }: { back?: boolean } = {}) => (
    <div>
      <ReviewSubNav topicId={topicId} dataMode={origin?.mode ?? null} />
      {back && (
        <div className="mt-6">
          <Button variant="secondary" href={backLink.href} {...backLink.linkProps}>
            {backLabel}
          </Button>
        </div>
      )}
      {children}
    </div>
  );
  const message = (text: ReactNode, tone: "plain" | "error" = "plain") =>
    frame(
      <div
        role={tone === "error" ? "alert" : undefined}
        data-testid="task-page-message"
        className={
          tone === "error"
            ? "mt-6 mc-notice text-sm"
            : "mt-6 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground"
        }
      >
        {text}
      </div>
    );
  const loading = frame(
    <div className="mt-6 flex flex-col gap-4">
      <Skeleton className="h-36 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );

  if (selection.isPending || termsPending) return loading;
  if (!runId) {
    // As on the results pages, a topic whose runs cannot be read has no run to show.
    const why = selection.data?.why ?? "none";
    return frame(why === "none" ? <NoExtraction topicId={topicId} /> : <NoRun why={why} />, { back: false });
  }
  if (indexQuery.isPending) return loading;
  if (indexQuery.isError) {
    return message("The review index could not be loaded, so this task can't be shown.", "error");
  }
  if (tasks && !task) return message("This review task isn't in the review index.");
  if (approved.loading) return loading;
  if (approved.failed) {
    return message(
      "The approved version could not be loaded, so no tasks are shown. Try again later, or turn off “Approved papers only” to review all papers.",
      "error"
    );
  }
  if (scope && task && !inScope) {
    return message(
      `This task's paper (${name(task.paperId)}) isn't in the approved version, so the task isn't shown. Put the paper back in Data → Table, or turn off “Approved papers only” on the Review page.`
    );
  }
  if (!inScope || docQuery.isPending || judgmentsStatus.isPending) return loading;
  if (judgmentsStatus.isError) {
    return message("This task's decisions could not be loaded, so it can't be shown.", "error");
  }
  if (docQuery.isError) {
    return message("This paper's review tasks could not be loaded, so this task can't be shown.", "error");
  }
  if (!detail || !docQuery.data) {
    return message("This review task isn't in its paper's review file.", "error");
  }

  return frame(
    <ReviewTaskView
      key={detail.id}
      topicId={topicId}
      runId={runId}
      base={base}
      origin={origin}
      backHref={backHref}
      backLabel={backLabel}
      doc={docQuery.data}
      detail={detail}
      task={inScope}
      queue={queue}
      judgments={judgments}
      userId={userId}
      readOnly={readOnly}
      decide={decide}
      nameOf={nameOf}
      comments={comments}
      reviewerName={reviewerName}
      addComment={addComment}
      storageMode={storageMode}
      terms={terms}
    />,
    { back: false }
  );
};

export default TopicReviewUnit;
