"use client";

import { Button, Card } from "@metacensus/library-ui";
import { Fragment, useMemo, useState } from "react";
import type {
  ReviewTaskDetail,
  ReviewTasksDocument,
} from "../data/reviewIndex";
import { count } from "../model/display";
import {
  questionLabel,
  questionRowCount,
  questionRowHeaders,
  taskQuestionSections,
} from "../model/reviewTaskPage";

type ReviewTaskQuestionListProps = {
  doc: ReviewTasksDocument;
  task: ReviewTaskDetail;
  focus: number | null;
  onFocus: (questionIndex: number) => void;
};

const toggle = (set: ReadonlySet<number>, i: number) => {
  const next = new Set(set);
  if (next.has(i)) next.delete(i);
  else next.add(i);
  return next;
};

type QuestionRowsToggleProps = {
  doc: ReviewTasksDocument;
  task: ReviewTaskDetail;
  questionIndex: number;
  open: boolean;
  onToggle: () => void;
  /** Cap the list's height (the one-question header can list many rows). */
  bounded?: boolean;
};

export const QuestionRowsToggle = ({
  doc,
  task,
  questionIndex,
  open,
  onToggle,
  bounded = false,
}: QuestionRowsToggleProps) => {
  const spans = questionRowHeaders(doc, task, task.questions[questionIndex]);
  if (!spans) return null;
  const listId = `question-rows-${questionIndex}`;
  return (
    <div>
      <Button
        type="button"
        variant="text"
        data-testid="task-question-rows-toggle"
        aria-expanded={open}
        aria-controls={listId}
        onClick={onToggle}
      >
        {open ? "▾" : "▸"} applies to{" "}
        {count(questionRowCount(task, questionIndex), "row", "rows")}
      </Button>
      {open && (
        <ul
          id={listId}
          data-testid="task-question-row-headers"
          className={`mt-2 flex flex-col gap-1 border-l-2 border-border pl-3 ${
            bounded ? "max-h-72 overflow-y-auto" : ""
          }`}
        >
          {spans.map(({ header, rows }, k) => (
            <li
              key={k}
              title={header?.full || undefined}
              className="text-sm [overflow-wrap:anywhere]"
            >
              <span>{header?.text ?? "Row"}</span>
              {rows > 1 && <span> · {count(rows, "row", "rows")}</span>}
              {header?.detail && <div>{header.detail}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const ReviewTaskQuestionList = ({
  doc,
  task,
  focus,
  onFocus,
}: ReviewTaskQuestionListProps) => {
  const [openRows, setOpenRows] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const sections = useMemo(() => taskQuestionSections(doc, task), [doc, task]);
  const n = task.questions.length;
  const studyWide = doc.study_wide.context;
  const shared = task.shared_context ?? "";

  const questionItem = (i: number) => {
    const question = task.questions[i];
    const isFocus = focus === i;
    const label = questionLabel(question);
    const rows = questionRowCount(task, i);
    const spans = questionRowHeaders(doc, task, question);
    return (
      <Card
        key={i}
        level={3}
        title={
          <span data-testid="task-question-text" title={question.field}>
            {label}
          </span>
        }
        meta={
          <>
            {question.basis && (
              <span
                data-testid="task-question-basis"
                className="block [overflow-wrap:anywhere]"
              >
                {question.basis}
              </span>
            )}
            {rows > 1 && !spans && (
              <span className="block">
                applies to {count(rows, "row", "rows")}
              </span>
            )}
          </>
        }
        action={
          <Button
            type="button"
            variant="secondary"
            data-testid="task-question"
            aria-current={isFocus ? "true" : undefined}
            onClick={() => onFocus(i)}
          >
            {isFocus ? "Showing its evidence" : "Show its evidence"}
          </Button>
        }
        className={isFocus ? "ring-2 ring-mc-line-accent" : undefined}
      >
        <QuestionRowsToggle
          doc={doc}
          task={task}
          questionIndex={i}
          open={openRows.has(i)}
          onToggle={() => setOpenRows((prev) => toggle(prev, i))}
        />
      </Card>
    );
  };

  return (
    <section
      data-testid="task-questions"
      aria-labelledby="task-questions-heading"
      className="flex flex-col gap-3"
    >
      <h2 id="task-questions-heading">
        Questions in this task ({n.toLocaleString("en-US")})
      </h2>
      {(shared || studyWide.length > 0) && (
        <p
          data-testid="task-shared-context"
          className="text-sm [overflow-wrap:anywhere]"
          title={doc.study_wide.full.join("\n") || undefined}
        >
          {studyWide.length > 0 && (
            <>
              <strong>Study-wide:</strong> {studyWide.join(" · ")}
              {shared && " · "}
            </>
          )}
          {shared && (
            <>
              <strong>Every row here:</strong> {shared}
            </>
          )}
        </p>
      )}
      <div className="flex max-h-96 flex-col gap-3 overflow-y-auto">
        {sections.map(({ header, questionIndexes }, s) => (
          <Fragment key={s}>
            {header && (
              <div
                data-testid="task-row-header"
                data-state={header.state}
                title={header.full || undefined}
              >
                <div className="text-sm font-bold [overflow-wrap:anywhere]">
                  {header.text}
                  {header.state === "several" && (
                    <span className="font-normal">
                      {" "}
                      · same answer on rows with different headers; one decision
                      covers every row
                    </span>
                  )}
                  {header.rows > 1 && (
                    <span className="font-normal">
                      {" "}
                      · {count(header.rows, "row", "rows")}
                    </span>
                  )}
                </div>
                {header.detail && (
                  <div className="text-sm [overflow-wrap:anywhere]">
                    {header.detail}
                  </div>
                )}
              </div>
            )}
            {questionIndexes.map(questionItem)}
          </Fragment>
        ))}
      </div>
    </section>
  );
};

export default ReviewTaskQuestionList;
