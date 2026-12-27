"use client";

import { useMemo, useState } from "react";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  PageHeader,
} from "@metacensus/library-ui";
import { useRouterLink } from "@/lib/routerLink";
import { taggedName } from "@/lib/accountTag";
import ReviewTaskList from "@/features/reviewer-workspace/components/ReviewTaskList";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import ReviewLandingFilters from "@/features/reviewer-workspace/components/ReviewLandingFilters";
import ReviewProgressHeader from "@/features/reviewer-workspace/components/ReviewProgressHeader";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import {
  parseReviewOrigin,
  unitHrefWithOrigin,
  withRun,
} from "@/features/reviewer-workspace/model/returnContext";
import ReviewStorageNotice from "@/features/reviewer-workspace/components/ReviewStorageNotice";
import {
  buildReviewLanding,
  REVIEW_LANDING_ALL,
  REVIEW_TASK_DEFAULT_FILTERS,
  type ReviewTaskRow,
} from "@/features/reviewer-workspace/model/reviewTasks";
import { NoRun, resultsIndexPath, useRunParam, useRunSelection, useRunTerms } from "@/features/extraction";
import { useReviewIndex } from "@/features/reviewer-workspace/hooks/useReviewIndex";
import { useReviewScope } from "@/features/reviewer-workspace/hooks/useReviewScope";
import { useReviewState } from "@/features/reviewer-workspace/hooks/useReviewState";
import {
  useReviewSessionFlag,
} from "@/features/reviewer-workspace/hooks/useSessionValue";
import { useLocation } from "@tanstack/react-router";

interface Props {
  params: { topicId: string };
}

const TopicReview = ({ params }: Props) => {
  const { topicId } = params;
  const base = `/topics/${topicId}/topic-review`;
  const routerLink = useRouterLink();
  const searchParams = new URLSearchParams(useLocation({ select: (location) => location.searchStr }));
  const origin = parseReviewOrigin(searchParams.get("from"), searchParams);
  const [filters, setFilters] = useState(REVIEW_TASK_DEFAULT_FILTERS);
  const [showCandidates, setShowCandidates] = useReviewSessionFlag("showCandidates");

  const runParam = useRunParam();
  const selection = useRunSelection(topicId);
  const runId = selection.data?.run?.id ?? null;
  // As on the results pages, a topic whose runs cannot be read has no run to show.
  const why = selection.isPending || runId ? undefined : (selection.data?.why ?? "none");
  const { terms, isPending: termsPending } = useRunTerms(topicId, selection.data?.run);
  const { query: indexQuery, index, tasks } = useReviewIndex(topicId, runId, terms);
  const approved = useReviewScope(topicId, runId, index);
  const { scope } = approved;
  const { judgments, judgmentsStatus, readOnly, nameOf, reviewerName, userId, storageMode } =
    useReviewState(topicId, runId);

  // A chosen paper that leaves the scope (approved papers only toggled) reads as
  // all papers until it is back in scope.
  const shownFilters = useMemo(
    () =>
      scope &&
      filters.paperId !== REVIEW_LANDING_ALL &&
      !scope.paperIds.includes(filters.paperId)
        ? { ...filters, paperId: REVIEW_LANDING_ALL }
        : filters,
    [scope, filters]
  );
  const landing = useMemo(
    () =>
      tasks && scope && !termsPending && !judgmentsStatus.isPending && !judgmentsStatus.isError
        ? buildReviewLanding({
            tasks,
            scope,
            judgments,
            filters: shownFilters,
            showCandidates,
          })
        : null,
    [tasks, scope, termsPending, judgmentsStatus.isPending, judgmentsStatus.isError, judgments, shownFilters, showCandidates]
  );

  const loading =
    runId !== null && (termsPending || indexQuery.isPending || judgmentsStatus.isPending || approved.loading);
  const approvedFailed = !indexQuery.isError && approved.failed;
  const emptyApproved = landing?.scope.emptyApproved ?? false;
  const listedCount = landing?.list.length ?? 0;
  const taskHref = (row: ReviewTaskRow) => unitHrefWithOrigin(base, row.task.id, origin, runParam);
  const filterBar = (
    <ReviewLandingFilters
      topicId={topicId}
      filters={shownFilters}
      paperIds={landing?.scope.paperIds ?? []}
      kinds={landing?.kinds ?? []}
      terms={terms}
      candidates={landing?.candidates ?? 0}
      visibleCount={listedCount}
      totalCount={landing?.rows.length ?? 0}
      onChange={setFilters}
      approvedOnly={approved.approvedOnly}
      onApprovedOnly={approved.setApprovedOnly}
      showCandidates={showCandidates}
      onShowCandidates={setShowCandidates}
    />
  );

  const startNext = landing?.next ? routerLink(taskHref(landing.next)) : null;
  const results = routerLink(resultsIndexPath(topicId, runParam));
  const analysis = routerLink(`/topics/${topicId}/topic-analysis`);
  const allDecided = !!landing && !landing.next && landing.panel.allDecided;
  const dataTable = routerLink(withRun(`${base}/data?mode=table`, runParam));

  return (
    <div>
      <ReviewSubNav topicId={topicId} dataMode={origin?.mode ?? null} />
      <ReviewStorageNotice mode={storageMode} />

      <PageHeader
        title="Extraction review"
        description={
          runId && (
          <>
            Tasks are grouped by kind; within each kind, required tasks come first, then those the run selected for a check.
            {reviewerName && (
              <span className="mt-1 block text-sm">
                Reviewing as <strong>{userId ? taggedName(reviewerName, userId) : reviewerName}</strong>.
              </span>
            )}
          </>
          )
        }
        action={
          startNext && (
            <Button variant="primary" {...startNext.linkProps} href={startNext.href}>
              Start next task
            </Button>
          )
        }
      />

      {landing && !emptyApproved && <ReviewProgressHeader panel={landing.panel} />}

      {selection.isPending && <LoadingState className="mt-6" label="Loading the run" />}
      {why === "none" && <NoExtraction topicId={topicId} />}
      {why && why !== "none" && (
        <div className="my-6">
          <NoRun why={why} />
        </div>
      )}

      {loading && <LoadingState className="mt-6" label="Loading the review" />}

      {indexQuery.isError && (
        <ErrorState className="mt-6">
          No extraction run is available to review for this topic yet. Run an
          extraction first, then return here to review it.
        </ErrorState>
      )}

      {judgmentsStatus.isError && (
        <ErrorState className="mt-6">
          The review's decisions could not be loaded. Try again later.
        </ErrorState>
      )}

      {readOnly && (
        <Notice className="mt-6" tone="info">
          {readOnly}
        </Notice>
      )}

      {approvedFailed && (
        <div className="mt-6 flex flex-col gap-4">
          {filterBar}
          <ErrorState>
            The approved version could not be loaded, so no tasks are shown. Try
            again, or turn off “Approved papers only” to review all papers.
          </ErrorState>
          <Button type="button" variant="secondary" size="compact" onClick={approved.retry}>
            Try again
          </Button>
        </div>
      )}

      {landing && emptyApproved && (
        <div className="mt-6 flex flex-col gap-4">
          {filterBar}
          <Notice tone="info">
            No paper is in the approved version. Put papers back in{" "}
            <a {...dataTable.linkProps} href={dataTable.href}>
              Data → Table
            </a>
            , or turn off “Approved papers only”.
          </Notice>
        </div>
      )}

      {landing && !emptyApproved && (
        <div className="mt-6 flex flex-col gap-4">
          {filterBar}

          {allDecided && (
            <Notice tone="positive" data-testid="all-decided">
              <p>Every task to check is decided.</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Button variant="secondary" size="compact" {...results.linkProps} href={results.href}>
                  Read the results
                </Button>
                <Button variant="secondary" size="compact" {...analysis.linkProps} href={analysis.href}>
                  Go to Analysis
                </Button>
              </div>
            </Notice>
          )}

          {listedCount === 0 && !(allDecided && shownFilters.status === "open") && (
            <EmptyState title="No tasks match these filters." />
          )}

          {listedCount > 0 && (
            <ReviewTaskList
              key={`${shownFilters.paperId}|${shownFilters.kind}|${shownFilters.status}`}
              topicId={topicId}
              rows={landing.list}
              taskHref={taskHref}
              nameOf={nameOf}
              terms={terms}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default TopicReview;
