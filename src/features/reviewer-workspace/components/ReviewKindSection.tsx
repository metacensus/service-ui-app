"use client";

import { useState } from "react";
import { Button, Card } from "@metacensus/library-ui";
import type {
  ReviewKindSection as ReviewKindSectionData,
  ReviewTaskRow as ReviewTaskRowData,
} from "../model/reviewTasks";
import { fmt } from "../model/display";
import { Of } from "./Of";
import ReviewTaskRow from "./ReviewTaskRow";

type ReviewKindSectionProps = {
  topicId: string;
  section: ReviewKindSectionData;
  taskHref: (row: ReviewTaskRowData) => string;
  open: boolean;
  onOpen: (open: boolean) => void;
};

/** Rows drawn at a time, so a run of thousands of tasks never fills the page at once. */
const PAGE = 100;

const ReviewKindSection = ({
  topicId,
  section,
  taskHref,
  open,
  onOpen,
}: ReviewKindSectionProps) => {
  const { heading, rows } = section;
  const [shown, setShown] = useState(PAGE);
  if (rows.length === 0) return null;

  return (
    <Card
      title={heading}
      level={2}
      as="section"
      meta={
        <>
          <Of count={section.decided} total={section.total} /> tasks decided
        </>
      }
      collapsible
      open={open}
      onOpenChange={onOpen}
    >
      <ul className="divide-y divide-border">
        {rows.slice(0, shown).map((r) => (
          <li key={r.task.id}>
            <ReviewTaskRow topicId={topicId} row={r} href={taskHref(r)} />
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
    </Card>
  );
};

export default ReviewKindSection;
