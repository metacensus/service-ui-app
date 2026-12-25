import { ApiError, type Judgment } from "@metacensus/library-api";
import { runFieldName, type RunTerms } from "@metacensus/library-ui";
import { cellText } from "@/features/extraction";
import { refusal } from "@/features/analysis/model/refusal";
import { isUnserved } from "@/lib/apiClient";
import type {
  ReviewSource,
  ReviewTaskDetail,
  ReviewTaskHeader,
  ReviewTaskQuestion,
  ReviewTasksDocument,
} from "../data/reviewIndex";
import type { UnitMember } from "../types";
import type { ValueRuleSet } from "./valueRules";
import { reviewState, type RowReviewState } from "./rowStatus";

export type TaskRowHeader = ReviewTaskHeader & {
  /** Rows of this task under the header. */
  rows: number;
};

export type TaskQuestionSection = {
  header: TaskRowHeader | null;
  questionIndexes: number[];
};

function taskHeader(
  doc: ReviewTasksDocument,
  task: ReviewTaskDetail,
  i: number
): TaskRowHeader | null {
  const entry = task.headers[i];
  const header = entry ? doc.headers[entry[0]] : undefined;
  return header ? { ...header, rows: entry[1] } : null;
}

export function taskQuestionSections(
  doc: ReviewTasksDocument,
  task: ReviewTaskDetail
): TaskQuestionSection[] {
  const several = task.headers.findIndex(
    ([h]) => doc.headers[h]?.state === "several"
  );
  const sections: (TaskQuestionSection & { key: number })[] = [];
  task.questions.forEach((question, i) => {
    const key = question.spans ? several : (question.header ?? -1);
    const last = sections[sections.length - 1];
    if (last && last.key === key) last.questionIndexes.push(i);
    else sections.push({ key, header: key >= 0 ? taskHeader(doc, task, key) : null, questionIndexes: [i] });
  });
  return sections.map(({ header, questionIndexes }) => ({ header, questionIndexes }));
}

export function questionRowHeaders(
  doc: ReviewTasksDocument,
  task: ReviewTaskDetail,
  question: ReviewTaskQuestion
): { header: TaskRowHeader | null; rows: number }[] | null {
  return question.spans
    ? question.spans.map(([h, rows]) => ({ header: taskHeader(doc, task, h), rows }))
    : null;
}

export const questionField = (question: ReviewTaskQuestion) => runFieldName(question.entity ?? "", question.field);

/** "n events = 2" */
export const questionLabel = (question: ReviewTaskQuestion) => `${questionField(question)} = ${question.value_text}`;

export const questionRowCount = (task: ReviewTaskDetail, questionIndex: number) =>
  new Set(task.questions[questionIndex].values.flatMap((v) => v.rows)).size;

export const taskQuestionMembers = (task: ReviewTaskDetail): UnitMember[][] =>
  task.questions.map((question) =>
    question.values
      .flatMap((value) => value.rows)
      .sort((a, b) => a - b)
      .map((row_index) => ({ row_index, field: question.field }))
  );

export type QuestionDetail = {
  value: unknown;
  sources: ReviewSource[];
  rules: ValueRuleSet | undefined;
};

export function questionDetail(
  doc: ReviewTasksDocument,
  task: ReviewTaskDetail,
  questionIndex: number
): QuestionDetail | null {
  const first = task.questions[questionIndex]?.values[0];
  if (!first) return null;
  return {
    value: first.value,
    sources: first.sources.map((i) => doc.evidence.sources[i]),
    rules: first.rules,
  };
}

export type TaskHistoryEntry = {
  id: string;
  state: RowReviewState;
  userId: string;
  at: string;
  /** A correction's value, as the cell shows it. */
  corrected: string;
  note: string;
};

/** Every member's judgments on the item, newest first. */
export function taskHistory(judgments: readonly Judgment[], itemKey: string, terms: RunTerms): TaskHistoryEntry[] {
  return judgments
    .filter((judgment) => judgment.itemKey === itemKey)
    .map((judgment) => ({
      id: judgment.id,
      state: reviewState([judgment], itemKey),
      userId: judgment.userId,
      at: judgment.recorded || judgment.acts[0]?.time || "",
      corrected: cellText({ field: "", values: judgment.corrected, evidenceKeys: [], derivations: [] }, terms),
      note: judgment.acts[0]?.note ?? "",
    }))
    .reverse();
}

export const NOT_MEMBER = "Only the topic's members decide review items.";
const UNSERVED = "Review decisions aren't served here yet, so this review is read-only.";

/** Why the run's judgments can be read but not decided here, from their failed read; null otherwise. */
export function readOnlyReason(error: unknown): string | null {
  if (isUnserved(error)) return UNSERVED;
  return error instanceof ApiError && error.failure?.code === "not_member" ? NOT_MEMBER : null;
}

/** A refused decision, in the words shown at the controls. */
export const decisionRefusal = (error: unknown): string =>
  refusal(error, {
    unavailable: UNSERVED,
    notMember: NOT_MEMBER,
    invalidContent: "This item is no longer in the run's review, or it can't be corrected.",
    notFound: "This item is no longer in the run's review.",
    fallback:
      (error instanceof ApiError && error.failure?.error) || "Could not record the decision. Try again.",
  });
