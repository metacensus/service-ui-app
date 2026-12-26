"use client";

import {
  Card,
  CommentThread,
  Notice,
  PageHeader,
  SourceRef,
  StatusChip,
  Timeline,
} from "@metacensus/library-ui";
import { ReviewLayout } from "@metacensus/library-ui/pdf";
import type { Judgment } from "@metacensus/library-api";
import { useMemo, useState } from "react";
import { useRunParam, useRunTerms, useSelectedRun, type JudgmentDecision } from "@/features/extraction";
import { PaperLink, useTopicPapers } from "@/features/papers";
import { useRouterLink } from "@/lib/routerLink";
import type {
  ReviewTaskDetail,
  ReviewTasksDocument,
} from "../data/reviewIndex";
import { count, wordsOrEmpty } from "../model/display";
import { unitHrefWithOrigin, type ReviewOrigin } from "../model/returnContext";
import {
  placeSource,
  questionSubject,
  subjectQuestion,
  useReviewEvidence,
} from "../model/reviewEvidence";
import {
  questionDetail,
  taskHistory,
  taskQuestionMembers,
} from "../model/reviewTaskPage";
import {
  nextUndecidedTask,
  type ReviewTask,
  type ReviewTaskRow,
} from "../model/reviewTasks";
import { reviewState, stateTone } from "../model/rowStatus";
import { kindHeading } from "../model/unitMeta";
import type { NewReviewComment, ReviewComment } from "../types";
import ActionControls from "./ActionControls";
import ReviewStorageNotice from "./ReviewStorageNotice";
import PublicationFileNotice from "./PublicationFileNotice";
import ReviewTaskQuestionList, {
  QuestionRowsToggle,
} from "./ReviewTaskQuestionList";
import ReviewValueDetail from "./ReviewValueDetail";
import SourceText from "./SourceText";
import { useNavigate } from "@tanstack/react-router";

type ReviewTaskViewProps = {
  topicId: string;
  runId: string;
  base: string;
  origin: ReviewOrigin | null;
  /** The landing, where the view goes when no task is next. */
  backHref: string;
  /** What the breadcrumb to the landing says. */
  backLabel: string;
  doc: ReviewTasksDocument;
  detail: ReviewTaskDetail;
  task: ReviewTask;
  queue: readonly ReviewTaskRow[];
  /** The run's judgments, every member's. */
  judgments: Judgment[];
  /** The signed-in member; the controls wait for it. */
  userId: string | undefined;
  /** Why no member decides here, shown in place of the controls. */
  readOnly: string | null;
  decide: (decision: JudgmentDecision) => Promise<unknown>;
  /** A member's name, by user id. */
  nameOf: (userId: string) => string;
  comments: ReviewComment[];
  reviewerName: string | null;
  addComment: (comment: NewReviewComment) => Promise<unknown>;
  /** Where comments are kept. */
  storageMode: "persistent" | "memory";
};

// What a one-question task says of the rows its one decision covers, when no row headers name them.
const rowEntriesLine = (rows: number) =>
  rows > 1 ? `Applies to ${rows.toLocaleString("en-US")} rows; the decision covers every one.` : "";

// Mount with `key` = task id, so a new task starts on its first question.
const ReviewTaskView = ({
  topicId,
  runId,
  base,
  origin,
  backHref,
  backLabel,
  doc,
  detail,
  task,
  queue,
  judgments,
  userId,
  readOnly,
  decide,
  nameOf,
  comments,
  reviewerName,
  addComment,
  storageMode,
}: ReviewTaskViewProps) => {
  const navigate = useNavigate();
  const runParam = useRunParam();
  const paperId = doc.paper_id;
  const { name } = useTopicPapers(topicId);
  const { terms } = useRunTerms(topicId, useSelectedRun(topicId).data);
  const n = detail.questions.length;
  const single = n === 1;
  const itemKey = task.itemKey;
  const rowEntries = useMemo(
    () => taskQuestionMembers(detail).reduce((sum, members) => sum + members.length, 0),
    [detail],
  );
  const [open, openSubject] = useState(questionSubject(0));
  // The question in focus changes only by a question: a passage the paper opens for a rule is no question.
  const [focus, setFocus] = useState(0);
  const openQuestion = (subject: string | undefined) => {
    openSubject(subject as string);
    const question = subjectQuestion(subject);
    if (question !== null) setFocus(question);
  };
  const [singleRowsOpen, setSingleRowsOpen] = useState(false);
  const { evidence, paper, fromPublication } = useReviewEvidence(
    topicId,
    runId,
    doc,
    detail,
    name(task.paperId),
  );

  // Every question holds a value, which `focusValue` below reads too.
  const focusDetail = questionDetail(doc, detail, focus)!;
  const focusValue = wordsOrEmpty(detail.questions[focus].values[0].value);

  // Any member's latest judgment is the task's state; the member's own is their decision.
  const taskState = reviewState(judgments, itemKey);
  const ownState = userId ? reviewState(judgments, itemKey, userId) : "open";
  const history = useMemo(() => taskHistory(judgments, itemKey, terms), [judgments, itemKey, terms]);
  // A "value" item covers one cell, whose kind its correction keeps.
  const cell = detail.kind === "value" ? (detail.questions[0]?.values[0]?.cell ?? null) : null;

  // A refused judgment throws to the controls, which show it; a rejection stays on the task.
  // The next task is never another paper's twin of the item just decided.
  const decideTask = async (decision: JudgmentDecision) => {
    await decide(decision);
    if (decision.act === "rejected") return;
    const rest = queue.filter((row) => row.task.id === detail.id || row.task.itemKey !== decision.itemKey);
    const next = nextUndecidedTask(rest, detail.id);
    void navigate({ to: next ? unitHrefWithOrigin(base, next.task.id, origin, runParam) : backHref });
  };

  const taskComments = comments.filter(
    (comment) => comment.unit_id === detail.id,
  );
  const backLink = useRouterLink()(backHref);
  const commenter = reviewerName?.trim() || null;

  const thread = {
    about: "Discussion on this task",
    level: 2 as const,
    defaultOpen: true,
    comments: taskComments.map((comment) => ({
      id: String(comment.id),
      author: { kind: "person" as const, name: comment.author },
      at: comment.created_at,
      body: comment.text,
    })),
  };

  // The item's kind and source line sit in "Where the value comes from".
  const meta = [kindHeading(detail.kind), detail.source_line].filter(Boolean).join(" · ");
  const rowsEntry = single && detail.questions[0].spans;
  const scope = single
    ? rowEntriesLine(rowEntries)
    : `${count(n, "question", "questions")}${
        detail.citations.length > 1
          ? `, all citing the same ${detail.citations.length.toLocaleString("en-US")} quotes`
          : ""
      } (${count(rowEntries, "row entry", "row entries")}) · one decision covers every question.`;

  const work = (
    <div className="flex flex-col gap-4">
      <Card
        as="section"
        level={2}
        title={
          n === 1
            ? "Question"
            : `Question ${(focus + 1).toLocaleString("en-US")} of ${n.toLocaleString("en-US")}`
        }
      >
        <div data-testid="task-decide" className="flex flex-col gap-3">
          <p
            data-testid="task-focus-question"
            className="font-bold [overflow-wrap:anywhere]"
          >
            {`Should ${detail.questions[focus].field} = `}
            <SourceRef evidence={evidence} subject={questionSubject(focus)}>
              {focusValue}
            </SourceRef>
            ?
          </p>
          {rowsEntry ? (
            <div data-testid="task-single-rows">
              <QuestionRowsToggle
                doc={doc}
                task={detail}
                questionIndex={0}
                open={singleRowsOpen}
                onToggle={() => setSingleRowsOpen((open) => !open)}
                bounded
              />
            </div>
          ) : (
            scope && (
              <p data-testid="task-scope" className="text-sm [overflow-wrap:anywhere]">
                {scope}
              </p>
            )
          )}
          {readOnly ? (
            <Notice>{readOnly}</Notice>
          ) : (
            <ActionControls
              itemKey={itemKey}
              state={ownState}
              ready={userId !== undefined}
              cell={cell}
              onDecide={decideTask}
            />
          )}
        </div>
      </Card>

      {!single && (
        <ReviewTaskQuestionList
          doc={doc}
          task={detail}
          focus={focus}
          onFocus={(i) => openQuestion(questionSubject(i))}
        />
      )}

      {fromPublication && <PublicationFileNotice />}

      <ReviewValueDetail
        evidence={evidence}
        subject={questionSubject(focus)}
        value={focusValue}
        rules={focusDetail.rules}
        sources={doc.evidence.sources}
        meta={meta}
      />

      {history.length > 0 && (
        <Card
          as="section"
          level={2}
          title={`Decision history (${history.length})`}
        >
          <div data-testid="task-history">
            <Timeline
              label="Decision history"
              order="newest"
              events={history.map((entry) => ({
                id: entry.id,
                at: entry.at,
                actor: { kind: "person", name: nameOf(entry.userId) },
                act: entry.corrected ? `${entry.state} to ${entry.corrected}` : entry.state,
                detail: entry.note || undefined,
              }))}
            />
          </div>
        </Card>
      )}

      <ReviewStorageNotice mode={storageMode} />

      {commenter ? (
        <CommentThread
          {...thread}
          me={{ kind: "person", name: commenter }}
          onReply={async (text) => {
            await addComment({
              run_id: runId,
              paper_id: paperId,
              row_index: null,
              field: null,
              unit_id: detail.id,
              author: commenter,
              text,
            });
          }}
        />
      ) : (
        <>
          <CommentThread {...thread} />
          <p className="text-sm">Comments need a signed-in member's name.</p>
        </>
      )}
    </div>
  );

  return (
    <div data-testid="review-task" className="my-3 flex min-w-0 flex-col gap-3 sm:my-6 sm:gap-6">
      <div data-testid="task-header" className="flex flex-col gap-2 sm:gap-3">
        <PageHeader
          title={
            <span data-testid="task-header-title" className="text-lg leading-snug sm:text-[length:inherit] sm:leading-[inherit]">
              <PaperLink topicId={topicId} paperId={task.paperId} /> · {detail.title}
            </span>
          }
          breadcrumb={[
            {
              href: backLink.href,
              label: backLabel,
              linkProps: backLink.linkProps,
            },
          ]}
          status={
            <span data-testid="task-header-count">
              <StatusChip tone={stateTone(taskState)}>{taskState}</StatusChip>
            </span>
          }
        />
      </div>

      <ReviewLayout
        evidence={evidence}
        label="Review work"
        storageKey="review-task"
        className="h-[80vh] min-h-[32rem]"
        open={open}
        onOpenChange={openQuestion}
        noPaperLabel={
          paper === "loading"
            ? "Loading the paper"
            : paper === "failed"
              ? "The paper could not be loaded"
              : "This paper has no PDF"
        }
        asideLabel="Source text"
        aside={(landing) => (
          <SourceText source={placeSource(doc, landing?.place)} />
        )}
      >
        {work}
      </ReviewLayout>
    </div>
  );
};

export default ReviewTaskView;
