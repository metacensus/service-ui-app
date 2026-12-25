import type { Tone } from "@metacensus/library-ui";
import type { Judgment } from "@metacensus/library-api";
import { judgedState, type JudgedState } from "@/features/extraction";
import type { ReviewIndexPaper } from "../data/reviewIndex";
import type { ReviewComment } from "../types";

export type RowReviewState = "approved" | "corrected" | "flagged" | "open";

const TONES: Record<RowReviewState, Tone> = {
  approved: "positive",
  corrected: "progress",
  flagged: "caution",
  open: "neutral",
};

/** The tone a value's review state is said in. */
export const stateTone = (state: RowReviewState): Tone => TONES[state];

const STATES: Record<JudgedState, RowReviewState> = {
  confirmed: "approved",
  corrected: "corrected",
  rejected: "flagged",
  open: "open",
};

/** An item's state by its latest judgment: the member's own with `userId`, any member's without. */
export const reviewState = (judgments: Judgment[], itemKey: string, userId?: string): RowReviewState =>
  STATES[judgedState(judgments, itemKey, userId)];

/** Approved or corrected; a flag stays open. */
export const isDecided = (state: RowReviewState) => state === "approved" || state === "corrected";

/** A paper's cells, by row and field, each in the state of the latest judgment on the items covering it. */
export function cellReviewStates(
  paper: ReviewIndexPaper | undefined,
  judgments: Judgment[]
): (rowIndex: number, field: string) => RowReviewState {
  const latest = new Map<string, number>();
  judgments.forEach((judgment, i) => latest.set(judgment.itemKey, i));
  const byCell = new Map<string, number>();
  const { fields, task_list } = paper ?? { fields: [], task_list: [] };
  for (const task of task_list) {
    const i = latest.get(task.item_key);
    if (i === undefined) continue;
    for (const [row, field] of task.members) {
      const cell = `${row} ${fields[field]}`;
      if ((byCell.get(cell) ?? -1) < i) byCell.set(cell, i);
    }
  }
  return (rowIndex, field) => {
    const judgment = judgments[byCell.get(`${rowIndex} ${field}`) ?? -1];
    return judgment ? reviewState([judgment], judgment.itemKey) : "open";
  };
}

function commentsFor(
  comments: ReviewComment[],
  paperId: string,
  rowIndex: number | null,
  field: string | null
): ReviewComment[] {
  return comments.filter(
    (comment) =>
      comment.paper_id === paperId &&
      (comment.row_index ?? null) === (rowIndex ?? null) &&
      (comment.field ?? null) === (field ?? null)
  );
}
