"use client";

import { Meter } from "@metacensus/library-ui";
import { fmt } from "../model/display";
import type { ReviewPanelStats } from "../model/reviewTasks";

/** The run's progress, stated once: what is left, and how much is decided, over one meter. */
const ReviewProgressHeader = ({ panel }: { panel: ReviewPanelStats }) => {
  if (panel.total === 0) return null;
  const text = `${fmt(panel.made)} of ${fmt(panel.total)} decided`;
  return (
    <div data-testid="review-progress" className="mt-4">
      <p className="text-sm text-foreground">
        <strong>{fmt(panel.remaining)} left</strong> · {text}
      </p>
      <Meter
        aria-label="Review tasks decided"
        value={panel.made}
        max={panel.total}
        valueText={text}
        tone={panel.allDecided ? "positive" : "progress"}
        className="mt-1 [&_.mc-meter-head]:hidden"
      />
    </div>
  );
};

export default ReviewProgressHeader;
