"use client";

import { StatusChip } from "@metacensus/library-ui";
import { useTopicPapers } from "@/features/papers";
import { useRouterLink } from "@/lib/routerLink";
import { count } from "../model/display";
import type { ReviewTaskRow as ReviewTaskRowData } from "../model/reviewTasks";

type ReviewTaskRowProps = {
  topicId: string;
  row: ReviewTaskRowData;
  href: string;
};

const ReviewTaskRow = ({ topicId, row, href }: ReviewTaskRowProps) => {
  const { name } = useTopicPapers(topicId);
  const routerLink = useRouterLink();
  const link = routerLink(href);
  const { task, progress } = row;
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
      </div>
      <div className="shrink-0">
        {cleared ? (
          <StatusChip tone="positive">Decided</StatusChip>
        ) : clearedMembers > 0 ? (
          <StatusChip tone="progress">
            {`${clearedMembers}/${task.unit.member_count} done`}
          </StatusChip>
        ) : (
          <StatusChip tone="neutral">Open</StatusChip>
        )}
      </div>
    </a>
  );
};

export default ReviewTaskRow;
