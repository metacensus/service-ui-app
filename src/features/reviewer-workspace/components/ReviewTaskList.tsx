"use client";

import { useState } from "react";
import { Button, type RunTerms } from "@metacensus/library-ui";
import type { ReviewTaskRow as ReviewTaskRowData } from "../model/reviewTasks";
import { fmt } from "../model/display";
import { Of } from "./Of";
import ReviewTaskRow from "./ReviewTaskRow";

/** Rows drawn at a time, so a run of thousands of tasks never fills the page at once. */
const PAGE = 100;

type ReviewTaskListProps = {
  topicId: string;
  rows: ReviewTaskRowData[];
  taskHref: (row: ReviewTaskRowData) => string;
  /** A member's name, by user id. */
  nameOf: (userId: string) => string;
  terms: RunTerms;
};

const ReviewTaskList = ({ topicId, rows, taskHref, nameOf, terms }: ReviewTaskListProps) => {
  const [shown, setShown] = useState(PAGE);
  return (
    <div>
      <ul className="divide-y divide-border rounded border border-border" data-testid="review-task-list">
        {rows.slice(0, shown).map((r) => (
          <li key={r.task.id}>
            <ReviewTaskRow topicId={topicId} row={r} href={taskHref(r)} nameOf={nameOf} terms={terms} />
          </li>
        ))}
      </ul>
      {rows.length > shown && (
        <div className="mt-3 flex items-center gap-3">
          <Button variant="secondary" size="compact" onClick={() => setShown(shown + PAGE)}>
            Show {fmt(Math.min(PAGE, rows.length - shown))} more
          </Button>
          <span className="text-xs text-muted-foreground">
            Showing <Of count={shown} total={rows.length} />
          </span>
        </div>
      )}
    </div>
  );
};

export default ReviewTaskList;
