import type { Judgment } from "@metacensus/library-api";
import type { UnitMember } from "../types";
import {
  type ReviewIndex,
  type ReviewTaskKind,
  type ReviewTaskLevel,
} from "../data/reviewIndex";
import { reviewState, type RowReviewState } from "./rowStatus";
import { compareKinds, kindHeading, kindsOf } from "./unitMeta";
import { computeUnitProgress, type DecisionUnit, type UnitProgress } from "./unitProgress";

export type ReviewTask = {
  id: string;
  paperId: string;
  /** The review item it judges. */
  itemKey: string;
  kind: ReviewTaskKind;
  /** As `ReviewIndexTask.certainty`. */
  level?: ReviewTaskLevel;
  /** Mandatory items open the default list, then the selected ones; the rest are candidates. */
  selected: boolean;
  mandatory: boolean;
  title: string;
  sourceLine: string;
  fieldCount: number;
  questionCount: number;
  unit: DecisionUnit;
};

/** Ambiguous first, then tasks the engine gives no certainty, then clean. */
const levelRank = (level: ReviewTaskLevel | undefined) =>
  level === "ambiguous" ? 0 : level === undefined ? 1 : 2;

const listRank = (task: ReviewTask) => (task.mandatory ? 0 : task.selected ? 1 : 2);

/** The default list is the mandatory and the selected tasks; the rest are candidates, shown on request. */
export const isListed = (task: ReviewTask, showCandidates: boolean): boolean =>
  showCandidates || task.mandatory || task.selected;

/** A task is queued unless it is clean and clean tasks are left out. */
export const isQueued = (task: ReviewTask, includeNonAmbiguous: boolean): boolean =>
  includeNonAmbiguous || task.level !== "clean";

/** Kinds in section order, then mandatory, selected and candidates within a kind, as the page shows them, then the most questions. */
function compareReviewTasks(a: ReviewTask, b: ReviewTask): number {
  return (
    compareKinds(a.kind, b.kind) ||
    listRank(a) - listRank(b) ||
    levelRank(a.level) - levelRank(b.level) ||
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
        level: t.certainty,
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

export type ReviewTaskRow = {
  task: ReviewTask;
  progress: UnitProgress;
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
    .map((task) => ({
      task,
      progress: computeUnitProgress(task.unit, reviewState(judgments, task.itemKey)),
    }));
}

export type ReviewLandingStatusFilter = "all" | "open" | "decided";

export const REVIEW_LANDING_ALL = "all";

export type ReviewTaskFilters = {
  /** A paper id, or "all". */
  paperId: string;
  status: ReviewLandingStatusFilter;
};

export const REVIEW_TASK_DEFAULT_FILTERS: ReviewTaskFilters = {
  paperId: REVIEW_LANDING_ALL,
  status: REVIEW_LANDING_ALL,
};

export function filterReviewTaskRows(
  rows: readonly ReviewTaskRow[],
  filters: ReviewTaskFilters
): ReviewTaskRow[] {
  return rows.filter(
    (row) =>
      (filters.paperId === REVIEW_LANDING_ALL || row.task.paperId === filters.paperId) &&
      !(filters.status === "open" && row.progress.cleared) &&
      !(filters.status === "decided" && !row.progress.cleared)
  );
}

export type ReviewKindSection = {
  kind: ReviewTaskKind;
  heading: string;
  decided: number;
  total: number;
  ambiguous: ReviewTaskRow[];
  confident: ReviewTaskRow[];
};

/** A section per kind of `kinds`, the run's, so a filter empties a section rather than removing it. */
export function reviewKindSections(
  rows: readonly ReviewTaskRow[],
  includeNonAmbiguous: boolean,
  kinds: readonly ReviewTaskKind[] = kindsOf(rows.map((row) => row.task))
): ReviewKindSection[] {
  return kinds.map((kind) => {
    const ofKind = rows.filter((row) => row.task.kind === kind);
    const ambiguous = ofKind.filter((row) => isQueued(row.task, false));
    const confident = ofKind.filter((row) => !isQueued(row.task, false));
    const counted = includeNonAmbiguous ? ofKind : ambiguous;
    return {
      kind,
      heading: kindHeading(kind),
      decided: counted.filter((row) => row.progress.cleared).length,
      total: counted.length,
      ambiguous,
      confident,
    };
  });
}

/** No wrap-around; with `afterTaskId`, the walk starts after it even when it is not queued. */
export function nextUndecidedTask(
  rows: readonly ReviewTaskRow[],
  includeNonAmbiguous: boolean,
  afterTaskId?: string | null
): ReviewTaskRow | null {
  const start =
    afterTaskId == null
      ? 0
      : rows.findIndex((row) => row.task.id === afterTaskId) + 1;
  return (
    rows
      .slice(start)
      .find(
        (row) =>
          !row.progress.cleared && isQueued(row.task, includeNonAmbiguous)
      ) ?? null
  );
}

// ---- the progress panel ----------------------------------------------------

export type ReviewPanelStats = {
  includeNonAmbiguous: boolean;
  made: number;
  total: number;
  remaining: number;
  allDecided: boolean;
  byKind: Record<ReviewTaskKind, { made: number; total: number }>;
};

export function computeReviewPanelStats(
  rows: readonly ReviewTaskRow[],
  scope: ReviewScope,
  includeNonAmbiguous: boolean,
  kinds: readonly ReviewTaskKind[] = kindsOf(rows.map((row) => row.task))
): ReviewPanelStats {
  const byKind: Record<ReviewTaskKind, { made: number; total: number }> = Object.fromEntries(
    kinds.map((kind) => [kind, { made: 0, total: 0 }])
  );
  let made = 0;
  let total = 0;
  for (const row of rows) {
    const { task } = row;
    if (!isQueued(task, includeNonAmbiguous)) continue;
    total += 1;
    byKind[task.kind].total += 1;
    if (row.progress.cleared) {
      made += 1;
      byKind[task.kind].made += 1;
    }
  }
  return {
    includeNonAmbiguous,
    made,
    total,
    remaining: total - made,
    allDecided: scope.paperIds.length > 0 && made === total,
    byKind,
  };
}

// ---- decided history -------------------------------------------------------

export type DecidedTaskEntry = {
  row: ReviewTaskRow;
  state: RowReviewState;
  /** The member whose judgment decides it, and when they judged. */
  userId: string;
  at: string;
};

export function decidedTaskHistory(
  rows: readonly ReviewTaskRow[],
  judgments: readonly Judgment[]
): DecidedTaskEntry[] {
  return rows
    .filter((row) => row.progress.cleared)
    .flatMap((row): DecidedTaskEntry[] => {
      const latest = judgments.filter((j) => j.itemKey === row.task.itemKey).at(-1);
      return latest
        ? [{ row, state: reviewState([latest], latest.itemKey), userId: latest.userId, at: latest.recorded || latest.acts[0]?.time || "" }]
        : [];
    });
}

// ---- the landing, assembled ------------------------------------------------

export type ReviewLanding = {
  scope: ReviewScope;
  rows: ReviewTaskRow[];
  /** Every review item of the run, whatever the scope and whether or not candidates are shown: what the tasks to check are counted against. */
  whole: number;
  /** The mandatory and selected tasks not yet decided, whether or not candidates are shown. */
  toCheck: number;
  sections: ReviewKindSection[];
  panel: ReviewPanelStats;
  next: ReviewTaskRow | null;
  /** The papers of the scope, by id: the filter names them. */
  paperOptions: string[];
};

export function buildReviewLanding(input: {
  tasks: readonly ReviewTask[];
  scope: ReviewScope;
  judgments: Judgment[];
  filters: ReviewTaskFilters;
  includeNonAmbiguous: boolean;
  /** Unselected candidates are left out unless shown. */
  showCandidates?: boolean;
}): ReviewLanding {
  const listed = input.tasks.filter((task) => isListed(task, input.showCandidates ?? false));
  const rows = reviewTaskRows(listed, input.scope, input.judgments);
  const kinds = kindsOf(input.tasks);
  const paperOptions = [...input.scope.paperIds];
  return {
    scope: input.scope,
    rows,
    whole: input.tasks.length,
    toCheck: computeReviewPanelStats(
      reviewTaskRows(
        input.tasks.filter((task) => isListed(task, false)),
        input.scope,
        input.judgments
      ),
      input.scope,
      input.includeNonAmbiguous,
      kinds
    ).remaining,
    sections: reviewKindSections(
      filterReviewTaskRows(rows, input.filters),
      input.includeNonAmbiguous,
      kinds
    ),
    panel: computeReviewPanelStats(rows, input.scope, input.includeNonAmbiguous, kinds),
    next: nextUndecidedTask(rows, input.includeNonAmbiguous),
    paperOptions,
  };
}
