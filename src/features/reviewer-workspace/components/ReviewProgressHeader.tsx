"use client";

import { Card, StatusChip, type RunTerms } from "@metacensus/library-ui";
import { fmt } from "../model/display";
import { Of } from "./Of";
import type { ReviewPanelStats } from "../model/reviewTasks";
import { kindAccent } from "../model/unitMeta";

type ReviewProgressHeaderProps = {
  panel: ReviewPanelStats;
  /** Every review item of the run, which the tasks to check are counted against. */
  whole: number;
  /** The tasks to check: mandatory and selected ones not yet decided. */
  toCheck: number;
  terms: RunTerms;
};

const ReviewProgressHeader = ({
  panel,
  whole,
  toCheck,
  terms,
}: ReviewProgressHeaderProps) => {
  return (
    <Card
      title="Progress"
      level={2}
      meta={
        <>
          <strong>
            <Of count={panel.made} total={panel.total} />
          </strong>{" "}
          review tasks decided
        </>
      }
      status={
        panel.allDecided ? (
          <StatusChip tone="positive">
            All tasks to check are decided
          </StatusChip>
        ) : (
          <StatusChip tone="progress">
            {`${fmt(panel.remaining)} ${panel.remaining === 1 ? "task" : "tasks"} remaining`}
          </StatusChip>
        )
      }
    >
      <div>
        <p className="mt-4 text-sm text-foreground" data-testid="to-check">
          To check: <strong><Of count={toCheck} total={whole} /></strong> review items in the run
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {Object.entries(panel.byKind).map(([kind, progress]) => {
            const accent = kindAccent(kind);
            // Never empty while something is decided, nor full while something is not.
            const pct =
              progress.total === 0 || progress.made === 0
                ? 0
                : progress.made >= progress.total
                  ? 100
                  : Math.min(99, Math.max(1, Math.round((progress.made / progress.total) * 100)));
            return (
              <div key={kind}>
                <div className="flex items-baseline justify-between text-xs">
                  <span className={`font-bold ${accent.text}`}>
                    {terms.reviewKind(kind)}
                  </span>
                  <span className="text-muted-foreground">
                    <Of count={progress.made} total={progress.total} />
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-secondary">
                  <div
                    className={`h-1.5 rounded-full ${accent.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
};

export default ReviewProgressHeader;
