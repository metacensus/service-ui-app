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
import ReviewDecidedHistory from "@/features/reviewer-workspace/components/ReviewDecidedHistory";
import ReviewKindSection from "@/features/reviewer-workspace/components/ReviewKindSection";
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
  readReviewExpansion,
  writeReviewExpansion,
} from "@/features/reviewer-workspace/model/reviewSession";
import {
  buildReviewLanding,
  decidedTaskHistory,
  REVIEW_LANDING_ALL,
  REVIEW_TASK_DEFAULT_FILTERS,
  type ReviewTaskRow,
} from "@/features/reviewer-workspace/model/reviewTasks";
import type { ReviewTaskKind } from "@/features/reviewer-workspace/data/reviewIndex";
import { NoRun, RunPicker, useRunParam, useRunSelection } from "@/features/extraction";
import { useReviewIndex } from "@/features/reviewer-workspace/hooks/useReviewIndex";
import { useReviewScope } from "@/features/reviewer-workspace/hooks/useReviewScope";
import { useReviewState } from "@/features/reviewer-workspace/hooks/useReviewState";
import {
  useReviewSessionFlag,
  useSessionValue,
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
  const [expansion, setExpansionValue] = useSessionValue(
    readReviewExpansion,
    writeReviewExpansion
  );
  const setExpansion = (kind: ReviewTaskKind, open: boolean) =>
    setExpansionValue({ ...expansion, [kind]: open });

  const runParam = useRunParam();
  const selection = useRunSelection(topicId);
  const runId = selection.data?.run?.id ?? null;
  // As on the results pages, a topic whose runs cannot be read has no run to show.
  const why = selection.isPending || runId ? undefined : (selection.data?.why ?? "none");
  const { query: indexQuery, index, tasks } = useReviewIndex(topicId, runId);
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
      tasks && scope && !judgmentsStatus.isPending && !judgmentsStatus.isError
        ? buildReviewLanding({
            tasks,
            scope,
            judgments,
            filters: shownFilters,
            showCandidates,
          })
        : null,
    [tasks, scope, judgmentsStatus.isPending, judgmentsStatus.isError, judgments, shownFilters, showCandidates]
  );

  const loading =
    runId !== null && (indexQuery.isPending || judgmentsStatus.isPending || approved.loading);
  const approvedFailed = !indexQuery.isError && approved.failed;
  const emptyApproved = landing?.scope.emptyApproved ?? false;
  const listedCount =
    landing?.sections.reduce((n, s) => n + s.rows.length, 0) ?? 0;
  const taskHref = (row: ReviewTaskRow) => unitHrefWithOrigin(base, row.task.id, origin, runParam);
  const decided = useMemo(
    () => (landing ? decidedTaskHistory(landing.rows, judgments) : []),
    [landing, judgments]
  );

  const filterBar = (
    <ReviewLandingFilters
      topicId={topicId}
      filters={shownFilters}
      paperIds={landing?.scope.paperIds ?? []}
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
            High-leverage extraction decisions, ordered by their impact on the
            evidence base.
            {reviewerName && (
              <>
                {" "}
                Reviewing as <strong>{userId ? taggedName(reviewerName, userId) : reviewerName}</strong>.
              </>
            )}
          </>
          )
        }
        actions={
          startNext && (
            <Button variant="primary" {...startNext.linkProps} href={startNext.href}>
              Start next task
            </Button>
          )
        }
      />

      {selection.isPending && <LoadingState className="mt-6" label="Loading the run" />}
      {why === "none" && <NoExtraction topicId={topicId} />}
      {why && why !== "none" && (
        <div className="mt-6 flex flex-col gap-6">
          <RunPicker topicId={topicId} />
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
          <ReviewProgressHeader
            panel={landing.panel}
            whole={landing.whole}
            toCheck={landing.toCheck}
          />

          {filterBar}

          {!landing.next && landing.panel.allDecided && (
            <Notice tone="success">
              All tasks to check are decided.
            </Notice>
          )}

          {listedCount === 0 && (
            <EmptyState>No tasks match these filters.</EmptyState>
          )}

          {landing.sections.map((section) => (
            <ReviewKindSection
              topicId={topicId}
              key={section.kind}
              section={section}
              taskHref={taskHref}
              open={expansion[section.kind] ?? false}
              onOpen={(open) => setExpansion(section.kind, open)}
            />
          ))}

          <p data-testid="landing-hint" className="text-xs text-muted-foreground">
            Select a task above to open it. Confirming or correcting a task
            opens the next undecided one.
          </p>

          <ReviewDecidedHistory topicId={topicId} entries={decided} taskHref={taskHref} nameOf={nameOf} />
        </div>
      )}
    </div>
  );
};

export default TopicReview;
