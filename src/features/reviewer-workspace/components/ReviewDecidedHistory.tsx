"use client";

import { useState } from "react";
import { Button, Card, Timeline, type TimelineEvent } from "@metacensus/library-ui";
import { useTopicPapers } from "@/features/papers";
import { useRouterLink } from "@/lib/routerLink";
import { fmt } from "../model/display";
import { Of } from "./Of";
import type { DecidedTaskEntry, ReviewTaskRow } from "../model/reviewTasks";

type ReviewDecidedHistoryProps = {
  topicId: string;
  entries: DecidedTaskEntry[];
  taskHref: (row: ReviewTaskRow) => string;
  /** A member's name, by user id. */
  nameOf: (userId: string) => string;
};

/** Entries drawn at a time, newest first. */
const PAGE = 100;

/** The newest `n` of `events`, whatever order they arrive in. */
const newest = (events: TimelineEvent[], n: number) =>
  events.length <= n ? events : [...events].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, n);

const ReviewDecidedHistory = ({ topicId, entries, taskHref, nameOf }: ReviewDecidedHistoryProps) => {
  const { name } = useTopicPapers(topicId);
  const routerLink = useRouterLink();
  const [shown, setShown] = useState(PAGE);
  const events: TimelineEvent[] = entries.map(
    ({ row, state, userId, at }) => {
      const link = routerLink(taskHref(row));
      return {
        id: row.task.id,
        at,
        actor: { kind: "person", name: nameOf(userId) },
        act: (
          <a {...link.linkProps} href={link.href} data-task-id={row.task.id}>
            {name(row.task.paperId)} · {row.task.title} → <strong>{state}</strong>
          </a>
        ),
      };
    }
  );

  return (
    <div data-testid="decided-history">
      <Card
        title={`Decided history (${fmt(entries.length)})`}
        level={2}
        collapsible
      >
        {events.length === 0 ? (
          <p>No tasks decided yet.</p>
        ) : (
          <>
            <Timeline label="Decided tasks" order="newest" events={newest(events, shown)} />
            {events.length > shown && (
              <div className="mt-3 flex items-center gap-3">
                <Button variant="secondary" size="compact" onClick={() => setShown(shown + PAGE)}>
                  Show {fmt(Math.min(PAGE, events.length - shown))} more
                </Button>
                <span className="text-xs text-muted-foreground">
                  Showing <Of count={shown} total={events.length} />
                </span>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
};

export default ReviewDecidedHistory;
