import type { Judgment } from "@metacensus/library-api";
import type { UnitMember } from "../types";
import { type ReviewIndex, type ReviewTaskKind } from "../data/reviewIndex";
import { reviewState, type RowReviewState } from "./rowStatus";
import { compareKinds, kindsOf } from "./unitMeta";
import { computeUnitProgress, type DecisionUnit, type UnitProgress } from "./unitProgress";

export type ReviewTask = {
  id: string;
  paperId: string;
  /** The review item it judges. */
  itemKey: string;
  kind: ReviewTaskKind;
  /** Mandatory items open the default list, then the selected ones; the rest are candidates. */
  selected: boolean;
  mandatory: boolean;
  title: string;
  sourceLine: string;
  fieldCount: number;
  questionCount: number;
  unit: DecisionUnit;
};

const listRank = (task: ReviewTask) => (task.mandatory ? 0 : task.selected ? 1 : 2);

/** The default list is the mandatory and the selected tasks; the rest are candidates, shown on request. */
export const isListed = (task: ReviewTask, showCandidates: boolean): boolean =>
  showCandidates || task.mandatory || task.selected;

/** Kinds in section order, then mandatory, selected and candidates within a kind, as the page shows them, then the most questions. */
function compareReviewTasks(a: ReviewTask, b: ReviewTask): number {
  return (
    compareKinds(a.kind, b.kind) ||
    listRank(a) - listRank(b) ||
    b.questionCount - a.questionCount ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

export function reviewTasksFromIndex(index: ReviewIndex): ReviewTask[] {
  const tasks: ReviewTask[] = [];
  for (const paper of index.papers) {
    for (const t of paper.task_list) {
      const members: UnitMember[] = t.members.map(([row_index, fi]) => ({
        row_index,
        field: paper.fields[fi],
      }));
      tasks.push({
        id: t.id,
        paperId: paper.paper_id,
        itemKey: t.item_key,
        kind: t.kind,
        selected: t.selected ?? true,
        mandatory: t.mandatory ?? false,
        title: t.title,
        sourceLine: t.source_line,
        fieldCount: new Set(t.members.map(([, fi]) => fi)).size,
        questionCount: t.question_count,
        unit: { id: t.id, paper_id: paper.paper_id, members, member_count: members.length },
      });
    }
  }
  return tasks.sort(compareReviewTasks);
}

// ---- scope -----------------------------------------------------------------

export type ReviewScope = {
  paperIds: string[];
  /** Approved papers only, and none of the run's papers is in the approved version. */
  emptyApproved: boolean;
};

/**
 * The papers Review covers: every paper of the run, or only those the approved
 * version holds. The approved version is required then, so a version that is
 * not read never falls back to all papers.
 */
export function resolveReviewScope(
  index: ReviewIndex,
  approvedOnly: boolean,
  removed: ReadonlyMap<string, unknown> | null
): ReviewScope {
  const all = index.papers.map((paper) => paper.paper_id);
  if (!approvedOnly) {
    return { paperIds: all, emptyApproved: false };
  }
  if (!removed) {
    throw new Error(
      "Review scope needs the approved version: it is not loaded, and Review never falls back to all papers."
    );
  }
  const paperIds = all.filter((paperId) => !removed.has(paperId));
  return { paperIds, emptyApproved: paperIds.length === 0 };
}

// ---- progress, filters, sections, queue ------------------------------------

/** A decided task's latest judgment: its state, the member who judged and when. */
export type TaskDecision = {
  state: RowReviewState;
  userId: string;
  at: string;
};

export type ReviewTaskRow = {
  task: ReviewTask;
  progress: UnitProgress;
  /** Set once the task is decided. */
  decision: TaskDecision | null;
};

const decisionOf = (task: ReviewTask, judgments: readonly Judgment[]): TaskDecision | null => {
  const latest = judgments.filter((j) => j.itemKey === task.itemKey).at(-1);
  return latest
    ? { state: reviewState([latest], latest.itemKey), userId: latest.userId, at: latest.recorded || latest.acts[0]?.time || "" }
    : null;
};

/** A task's state is the latest judgment on its item by any member. */
export function reviewTaskRows(
  tasks: readonly ReviewTask[],
  scope: ReviewScope,
  judgments: Judgment[]
): ReviewTaskRow[] {
  const inScope = new Set(scope.paperIds);
  return tasks
    .filter((task) => inScope.has(task.paperId))
    .map((task) => {
      const progress = computeUnitProgress(task.unit, reviewState(judgments, task.itemKey));
      return { task, progress, decision: progress.cleared ? decisionOf(task, judgments) : null };
    });
}

export type ReviewLandingStatusFilter = "all" | "open" | "decided";

export const REVIEW_LANDING_ALL = "all";

export type ReviewTaskFilters = {
  /** A paper id, or "all". */
  paperId: string;
  /** A task kind, or "all". */
  kind: string;
  status: ReviewLandingStatusFilter;
};

export const REVIEW_TASK_DEFAULT_FILTERS: ReviewTaskFilters = {
  paperId: REVIEW_LANDING_ALL,
  kind: REVIEW_LANDING_ALL,
  status: "open",
};

export function filterReviewTaskRows(
  rows: readonly ReviewTaskRow[],
  filters: ReviewTaskFilters
): ReviewTaskRow[] {
  return rows.filter(
    (row) =>
      (filters.paperId === REVIEW_LANDING_ALL || row.task.paperId === filters.paperId) &&
      (filters.kind === REVIEW_LANDING_ALL || row.task.kind === filters.kind) &&
      !(filters.status === "open" && row.progress.cleared) &&
      !(filters.status === "decided" && !row.progress.cleared)
  );
}

/** Decided rows, the latest decision first. */
export function sortDecidedNewest(rows: readonly ReviewTaskRow[]): ReviewTaskRow[] {
  const at = (row: ReviewTaskRow) => row.decision?.at ?? "";
  return [...rows].sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0));
}

/** The first undecided row, after `afterTaskId` when given; no wrap-around. */
export function nextUndecidedTask(
  rows: readonly ReviewTaskRow[],
  afterTaskId?: string | null
): ReviewTaskRow | null {
  const start =
    afterTaskId == null
      ? 0
      : rows.findIndex((row) => row.task.id === afterTaskId) + 1;
  return rows.slice(start).find((row) => !row.progress.cleared) ?? null;
}

// ---- the progress line ----------------------------------------------------

export type ReviewPanelStats = {
  made: number;
  total: number;
  remaining: number;
  allDecided: boolean;
};

export function computeReviewPanelStats(
  rows: readonly ReviewTaskRow[],
  scope: ReviewScope
): ReviewPanelStats {
  const made = rows.filter((row) => row.progress.cleared).length;
  const total = rows.length;
  return {
    made,
    total,
    remaining: total - made,
    allDecided: scope.paperIds.length > 0 && made === total,
  };
}

// ---- the landing, assembled ------------------------------------------------

export type ReviewLanding = {
  scope: ReviewScope;
  rows: ReviewTaskRow[];
  /** The kinds the run holds, for the kind filter. */
  kinds: ReviewTaskKind[];
  /** The unselected candidates in scope, which the toggle adds to the list. */
  candidates: number;
  /** The listed rows the filters leave, in the order Start next follows; decided ones newest first when Status is Decided. */
  list: ReviewTaskRow[];
  panel: ReviewPanelStats;
  next: ReviewTaskRow | null;
};

export function buildReviewLanding(input: {
  tasks: readonly ReviewTask[];
  scope: ReviewScope;
  judgments: Judgment[];
  filters: ReviewTaskFilters;
  /** Unselected candidates are left out unless shown. */
  showCandidates?: boolean;
}): ReviewLanding {
  const listed = input.tasks.filter((task) => isListed(task, input.showCandidates ?? false));
  const rows = reviewTaskRows(listed, input.scope, input.judgments);
  const inScope = new Set(input.scope.paperIds);
  const filtered = filterReviewTaskRows(rows, input.filters);
  return {
    scope: input.scope,
    rows,
    kinds: kindsOf(input.tasks),
    candidates: input.tasks.filter((task) => inScope.has(task.paperId) && !isListed(task, false)).length,
    list: input.filters.status === "decided" ? sortDecidedNewest(filtered) : filtered,
    panel: computeReviewPanelStats(rows, input.scope),
    next: nextUndecidedTask(rows),
  };
}
