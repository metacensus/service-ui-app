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
  confidentOpen: boolean;
  onConfidentOpen: (open: boolean) => void;
};

/** Rows drawn at a time, so a run of thousands of tasks never fills the page at once. */
const PAGE = 100;

const ReviewKindSection = ({
  topicId,
  section,
  taskHref,
  open,
  onOpen,
  confidentOpen,
  onConfidentOpen,
}: ReviewKindSectionProps) => {
  const { heading, ambiguous, confident } = section;
  const [shown, setShown] = useState({ ambiguous: PAGE, confident: PAGE });
  if (ambiguous.length + confident.length === 0) return null;
  const rows = (list: ReviewTaskRowData[], part: keyof typeof shown) => (
    <>
      <ul className="divide-y divide-border">
        {list.slice(0, shown[part]).map((r) => (
          <li key={r.task.id}>
            <ReviewTaskRow topicId={topicId} row={r} href={taskHref(r)} />
          </li>
        ))}
      </ul>
      {list.length > shown[part] && (
        <div className="mt-3 flex items-center gap-3">
          <Button variant="secondary" size="compact" onClick={() => setShown({ ...shown, [part]: shown[part] + PAGE })}>
            Show {fmt(Math.min(PAGE, list.length - shown[part]))} more
          </Button>
          <span className="text-xs text-muted-foreground">
            Showing <Of count={shown[part]} total={list.length} />
          </span>
        </div>
      )}
    </>
  );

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
      {ambiguous.length > 0 && rows(ambiguous, "ambiguous")}
      {confident.length > 0 && (
        <Card
          title={`Confident extractions (${fmt(confident.length)})`}
          level={3}
          collapsible
          open={confidentOpen}
          onOpenChange={onConfidentOpen}
        >
          {rows(confident, "confident")}
        </Card>
      )}
    </Card>
  );
};

export default ReviewKindSection;
