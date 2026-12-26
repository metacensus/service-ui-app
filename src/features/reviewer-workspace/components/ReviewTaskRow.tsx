"use client";

import { Chip, StatusChip, longDate } from "@metacensus/library-ui";
import { useTopicPapers } from "@/features/papers";
import { useRouterLink } from "@/lib/routerLink";
import { count } from "../model/display";
import { kindHeading } from "../model/unitMeta";
import type { ReviewTaskRow as ReviewTaskRowData } from "../model/reviewTasks";

type ReviewTaskRowProps = {
  topicId: string;
  row: ReviewTaskRowData;
  href: string;
  /** A member's name, by user id, for a decided task's line. */
  nameOf: (userId: string) => string;
};

const ReviewTaskRow = ({ topicId, row, href, nameOf }: ReviewTaskRowProps) => {
  const { name } = useTopicPapers(topicId);
  const routerLink = useRouterLink();
  const link = routerLink(href);
  const { task, progress, decision } = row;
  const { cleared, clearedMembers } = progress;

  return (
    <a
      {...link.linkProps}
      href={link.href}
      data-task-id={task.id}
      className="flex min-w-0 flex-col gap-2 px-4 py-3 hover:bg-secondary lg:flex-row lg:items-start lg:justify-between"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Chip family="grey">{kindHeading(task.kind)}</Chip>
          {task.mandatory && <Chip family="purple">Required</Chip>}
          <span>{name(task.paperId)}</span>
          <span aria-hidden="true">·</span>
          <span>{count(task.fieldCount, "field", "fields")}</span>
          <span aria-hidden="true">·</span>
          <span title="Questions in this task; one decision covers them all">
            {count(task.questionCount, "question", "questions")}
          </span>
        </div>
        <div className="mt-1 font-medium [overflow-wrap:anywhere]">{task.title}</div>
        {task.sourceLine && (
          <div className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {task.sourceLine}
          </div>
        )}
        {decision && (
          <div className="mt-0.5 text-xs text-muted-foreground" data-testid="decided-line">
            Decided by {nameOf(decision.userId)}: {decision.state}
            {decision.at && !Number.isNaN(Date.parse(decision.at)) && <> on {longDate(new Date(decision.at))}</>}
          </div>
        )}
      </div>
      <div className="shrink-0">
        {cleared ? (
          <StatusChip tone="positive">Decided</StatusChip>
        ) : clearedMembers > 0 ? (
          <StatusChip tone="progress">
            {`${clearedMembers} of ${task.unit.member_count} done`}
          </StatusChip>
        ) : (
          <StatusChip tone="neutral">Open</StatusChip>
        )}
      </div>
    </a>
  );
};

export default ReviewTaskRow;
