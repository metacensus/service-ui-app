import { describe, expect, it } from "vitest";
import { reviewTaskId } from "../data/api-units";
import { Provenance_Act, type Judgment } from "@metacensus/library-api";
import {
  DISPLAY_ORDER,
  fixtureIndex,
  judgment,
  T1,
  T2,
  T3,
  T4,
  U1,
  U2,
  V1,
  removedOf,
  RUN,
} from "./__fixtures__/reviewTaskFixtures";
import { kindsOf } from "./unitMeta";
import {
  buildReviewLanding,
  computeReviewPanelStats,
  decidedTaskHistory,
  filterReviewTaskRows,
  nextUndecidedTask,
  resolveReviewScope,
  REVIEW_TASK_DEFAULT_FILTERS,
  reviewKindSections,
  reviewTaskRows,
  reviewTasksFromIndex,
  type ReviewTask,
  type ReviewTaskFilters,
} from "./reviewTasks";

const tasks = reviewTasksFromIndex(fixtureIndex());
const byId = new Map(tasks.map((t) => [t.id, t]));
const approve = (...ids: string[]): Judgment[] => ids.map((id) => judgment(byId.get(id)!.itemKey));

function landing(
  scope: ReturnType<typeof resolveReviewScope>,
  judgments: Judgment[] = [],
  filters: ReviewTaskFilters = REVIEW_TASK_DEFAULT_FILTERS,
  includeNonAmbiguous = false
) {
  return buildReviewLanding({ tasks, scope, judgments, filters, includeNonAmbiguous });
}

const ids = (rows: { task: ReviewTask }[]) => rows.map((row) => row.task.id);
const papersOf = (rows: { task: ReviewTask }[]) => [...new Set(rows.map((r) => r.task.paperId))];

describe("tasks from the index", () => {
  it("are every task_list entry, in display order across papers, as ReviewUnits", () => {
    expect(ids(tasks.map((task) => ({ task })))).toEqual(DISPLAY_ORDER);
    const t1 = byId.get(T1.id)!;
    expect(t1.unit.members).toEqual([
      { row_index: 0, field: "a" },
      { row_index: 1, field: "a" },
      { row_index: 2, field: "b" },
    ]);
    expect(t1.unit).toMatchObject({ id: T1.id, paper_id: "P1", member_count: 3 });
    expect([t1.kind, t1.level, t1.questionCount, t1.fieldCount]).toEqual([
      "inferred",
      "ambiguous",
      2,
      2,
    ]);
  });
});

describe("scope: only approved papers' tasks enter the queue, panel and sections", () => {
  it("only approved papers' tasks enter the queue, stats and sections; filters apply after scope", () => {
    const scope = resolveReviewScope(fixtureIndex(), true, removedOf("P2"));
    expect(scope).toEqual({ paperIds: ["P1", "P3"], emptyApproved: false });

    const view = landing(scope);
    expect(papersOf(view.rows)).toEqual(["P1", "P3"]);
    expect(ids(view.rows)).toEqual([T1.id, T2.id, T3.id, T4.id, V1.id]);
    expect(view.panel.total).toBe(2); // T1, T3: the ambiguous tasks in scope
    expect(view.paperOptions).toEqual(["P1", "P3"]);
    expect(view.sections.flatMap((s) => [...s.ambiguous, ...s.confident]).every((r) => r.task.paperId !== "P2")).toBe(true);
    expect(view.next?.task.id).toBe(T1.id);

    // Filters narrow the listed tasks after scope; the queue and panel keep the scope.
    const listedPerKind = (v: typeof view) => v.sections.map((s) => s.ambiguous.length + s.confident.length);
    const filtered = landing(scope, [], { paperId: "P3", status: "all" });
    expect(listedPerKind(filtered)).toEqual([0, 0, 1]);
    expect(filtered.rows).toHaveLength(5);
    expect(filtered.panel).toEqual(view.panel);
    // A filter naming a paper out of scope lists nothing: it never widens scope.
    expect(listedPerKind(landing(scope, [], { paperId: "P2", status: "all" }))).toEqual([0, 0, 0]);
  });
});

describe("scope: turning approved papers only off and on changes no removal or decision", () => {
  it("off gives every index paper with the filters kept; on restores the approved ones; nothing is written", () => {
    const removed = removedOf("P1", "P3");
    const actions = approve(U1.id);
    const before = JSON.parse(JSON.stringify({ removed: [...removed], actions }));
    const filters: ReviewTaskFilters = { paperId: "all", status: "open" };

    const on = landing(resolveReviewScope(fixtureIndex(), true, removed), actions, filters);
    const off = landing(resolveReviewScope(fixtureIndex(), false, removed), actions, filters);
    const onAgain = landing(resolveReviewScope(fixtureIndex(), true, removed), actions, filters);

    expect(papersOf(on.rows)).toEqual(["P2"]);
    expect(off.scope).toEqual({ paperIds: ["P1", "P2", "P3"], emptyApproved: false });
    expect(off.rows).toHaveLength(7);
    // The status filter still applies with the toggle off: U1 is decided, so not listed.
    const listed = (v: typeof off) => v.sections.flatMap((s) => [...s.ambiguous, ...s.confident]);
    expect(ids(listed(off))).not.toContain(U1.id);
    expect(listed(off)).toHaveLength(6);
    expect(onAgain).toEqual(on);
    // Neither toggle changed the scope or decisions.
    expect({ removed: [...removed], actions }).toEqual(before);
  });

  it("off needs no approved version; on without a read throws instead of showing all papers", () => {
    expect(resolveReviewScope(fixtureIndex(), false, null).paperIds).toEqual(["P1", "P2", "P3"]);
    expect(() => resolveReviewScope(fixtureIndex(), true, null)).toThrow("never falls back");
  });
});

describe("scope: an empty or unread approved version never becomes all papers", () => {
  it("no approved paper gives an explicit empty scope: 0 in queue, stats and next", () => {
    const scope = resolveReviewScope(fixtureIndex(), true, removedOf("P1", "P2", "P3"));
    expect(scope).toEqual({ paperIds: [], emptyApproved: true });
    const view = landing(scope);
    expect(view.rows).toEqual([]);
    expect(view.next).toBeNull();
    expect(view.panel).toMatchObject({ made: 0, total: 0, allDecided: false });
    expect(view.paperOptions).toEqual([]);
    expect(view.sections.map((s) => s.total)).toEqual([0, 0, 0]);
    // An empty scope is never "all decided", with the selector on either.
    expect(landing(scope, [], REVIEW_TASK_DEFAULT_FILTERS, true).panel.allDecided).toBe(false);
    // "Approved papers only" off shows every paper.
    expect(landing(resolveReviewScope(fixtureIndex(), false, removedOf("P1", "P2", "P3"))).rows).toHaveLength(7);
  });
});

describe("scope: decisions stay recorded while their paper is removed", () => {
  it("a decided task's paper is removed and put back; its task is decided again, no action removed", () => {
    const actions = approve(U1.id);
    const count = actions.length;
    const all = resolveReviewScope(fixtureIndex(), true, removedOf());
    const without = resolveReviewScope(fixtureIndex(), true, removedOf("P2"));

    const decided = (v: ReturnType<typeof landing>) =>
      v.rows.find((r) => r.task.id === U1.id)?.progress.cleared;
    expect(decided(landing(all, actions))).toBe(true);
    expect(decided(landing(without, actions))).toBeUndefined();
    expect(decided(landing(all, actions))).toBe(true);
    expect(decided(landing(resolveReviewScope(fixtureIndex(), false, null), actions))).toBe(true);
    expect(actions).toHaveLength(count);
  });
});

describe("tasks come only from the index task list", () => {
  it("tasks come only from task_list; a review_units.json unit never reaches the queue", () => {
    const view = landing(resolveReviewScope(fixtureIndex(), false, null));
    const indexIds = fixtureIndex().papers.flatMap((p) => p.task_list.map((t) => t.id));
    expect(ids(view.rows).sort()).toEqual([...indexIds].sort());
  });
});

describe("the panel counts ambiguous tasks unless non-ambiguous are included", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);

  it("off counts ambiguous tasks only; on counts every task; Confident keeps its own counts", () => {
    const actions = approve(T2.id, U1.id);
    const off = landing(all, actions);
    expect(off.panel).toMatchObject({
      includeNonAmbiguous: false,
      made: 1,
      total: 3,
      remaining: 2,
      allDecided: false,
      byKind: { inferred: { made: 0, total: 1 }, derived: { made: 1, total: 2 }, verbatim: { made: 0, total: 0 } },
    });
    const on = landing(all, actions, REVIEW_TASK_DEFAULT_FILTERS, true);
    expect(on.panel).toMatchObject({
      includeNonAmbiguous: true,
      made: 2,
      total: 7,
      byKind: { inferred: { made: 1, total: 2 }, derived: { made: 1, total: 3 }, verbatim: { made: 0, total: 2 } },
    });
    expect(off.paperOptions).toEqual(["P1", "P2", "P3"]);
  });

  it("panel counts ignore the filters", () => {
    const rows = reviewTaskRows(tasks, all, []);
    const listed = filterReviewTaskRows(rows, { paperId: "P1", status: "decided" });
    expect(listed).toEqual([]);
    expect(computeReviewPanelStats(rows, all, false).total).toBe(3);
    expect(reviewKindSections(listed, false, kindsOf(tasks)).map((s) => s.total)).toEqual([0, 0, 0]);
    expect(reviewKindSections(listed, true, kindsOf(tasks)).map((s) => s.total)).toEqual([0, 0, 0]);
  });
});

describe("kind headers follow the selector; Confident keeps its own counts", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);
  const header = (view: ReturnType<typeof landing>) =>
    view.sections.map((s) => [s.heading, s.decided, s.total, s.ambiguous.length, s.confident.length]);

  it("off counts the listed ambiguous tasks; on counts every listed task", () => {
    const actions = approve(T2.id, U1.id);
    expect(header(landing(all, actions))).toEqual([
      ["Inferred", 0, 1, 1, 1],
      ["Derived", 1, 2, 2, 1],
      ["Verbatim", 0, 0, 0, 2],
    ]);
    expect(header(landing(all, actions, REVIEW_TASK_DEFAULT_FILTERS, true))).toEqual([
      ["Inferred", 1, 2, 1, 1],
      ["Derived", 1, 3, 2, 1],
      ["Verbatim", 0, 2, 0, 2],
    ]);
  });

  it("headers count over the filtered rows in both states", () => {
    const actions = approve(T2.id, U1.id);
    const filters: ReviewTaskFilters = { paperId: "all", status: "open" };
    expect(header(landing(all, actions, filters))).toEqual([
      ["Inferred", 0, 1, 1, 0],
      ["Derived", 0, 1, 1, 1],
      ["Verbatim", 0, 0, 0, 2],
    ]);
    expect(header(landing(all, actions, filters, true))).toEqual([
      ["Inferred", 0, 1, 1, 0],
      ["Derived", 0, 2, 1, 1],
      ["Verbatim", 0, 2, 0, 2],
    ]);
  });
});

describe("completion: every counted task decided", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);

  it("off: deciding every ambiguous task completes with clean tasks open; on: not until they are decided", () => {
    const actions = approve(T1.id, T3.id, U1.id);
    const off = landing(all, actions);
    expect(off.panel).toMatchObject({ made: 3, total: 3, remaining: 0, allDecided: true });
    expect(off.next).toBeNull();
    expect(off.rows.filter((r) => !r.progress.cleared).map((r) => r.task.id)).toEqual([T2.id, U2.id, T4.id, V1.id]);

    const on = landing(all, actions, REVIEW_TASK_DEFAULT_FILTERS, true);
    expect(on.panel).toMatchObject({ made: 3, total: 7, remaining: 4, allDecided: false });
    expect(on.next?.task.id).toBe(T2.id);

    const every = [...actions, ...approve(T2.id, U2.id, T4.id, V1.id)];
    const onDone = landing(all, every, REVIEW_TASK_DEFAULT_FILTERS, true);
    expect(onDone.panel).toMatchObject({ made: 7, total: 7, remaining: 0, allDecided: true });
    expect(onDone.next).toBeNull();
    expect(landing(all, every).panel).toMatchObject({ made: 3, total: 3, allDecided: true });
    expect(landing(all, every).next).toBeNull();
  });

  it("a non-empty scope with no counted task is all decided; an empty scope is not", () => {
    const p3 = resolveReviewScope(fixtureIndex(), true, removedOf("P1", "P2"));
    const off = landing(p3);
    expect(off.panel).toMatchObject({ made: 0, total: 0, allDecided: true });
    expect(off.next).toBeNull();
    const on = landing(p3, [], REVIEW_TASK_DEFAULT_FILTERS, true);
    expect(on.panel).toMatchObject({ made: 0, total: 1, allDecided: false });
    expect(on.next?.task.id).toBe(V1.id);
    const empty = resolveReviewScope(fixtureIndex(), true, removedOf("P1", "P2", "P3"));
    expect(landing(empty).panel).toMatchObject({ made: 0, total: 0, allDecided: false });
    expect(landing(empty, [], REVIEW_TASK_DEFAULT_FILTERS, true).panel.allDecided).toBe(false);
  });

  it("a flag leaves the task open, so the scope is not complete", () => {
    const flagged = [...approve(T1.id, U1.id), judgment(T3.item_key, Provenance_Act.Rejected)];
    const view = landing(all, flagged);
    expect(view.panel).toMatchObject({ made: 2, total: 3, allDecided: false });
    expect(view.next?.task.id).toBe(T3.id);
  });
});

describe("the queue follows the selector, in display order", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);

  it("on: next-undecided walks display order across kinds and levels, clean included, skipping decided tasks", () => {
    const rows = reviewTaskRows(tasks, all, approve(T1.id, T3.id));
    expect(nextUndecidedTask(rows, true)?.task.id).toBe(T2.id); // clean, before the Derived tasks
    expect(nextUndecidedTask(rows, true, T2.id)?.task.id).toBe(U1.id); // T3 is decided
    expect(nextUndecidedTask(rows, true, U2.id)?.task.id).toBe(T4.id);
    expect(nextUndecidedTask(rows, true, V1.id)).toBeNull(); // the last: no wrap-around
    expect(nextUndecidedTask(rows, true, "not-in-scope")?.task.id).toBe(T2.id);
  });

  it("off: next-undecided walks only the ambiguous tasks, skipping clean and decided ones", () => {
    const rows = reviewTaskRows(tasks, all, approve(T1.id));
    expect(nextUndecidedTask(rows, false)?.task.id).toBe(T3.id); // T2 is clean
    expect(nextUndecidedTask(rows, false, T1.id)?.task.id).toBe(T3.id);
    expect(nextUndecidedTask(rows, false, T3.id)?.task.id).toBe(U1.id);
    expect(nextUndecidedTask(rows, false, U1.id)).toBeNull(); // clean tasks after it: none queued, no wrap-around
    expect(nextUndecidedTask(rows, false, "not-in-scope")?.task.id).toBe(T3.id);
  });

  it("off, after a clean task: the next undecided ambiguous task after it, or none", () => {
    const rows = reviewTaskRows(tasks, all, []);
    expect(nextUndecidedTask(rows, false, T2.id)?.task.id).toBe(T3.id); // T2 is clean
    expect(nextUndecidedTask(rows, false, U2.id)).toBeNull(); // only clean tasks follow U2
    const decidedT3 = reviewTaskRows(tasks, all, approve(T3.id));
    expect(nextUndecidedTask(decidedT3, false, T2.id)?.task.id).toBe(U1.id);
    // Earlier undecided ambiguous tasks are not revisited: no wrap-around.
    expect(nextUndecidedTask(rows, false, V1.id)).toBeNull();
  });

  it("the landing's next follows the selector", () => {
    const actions = approve(T1.id);
    expect(landing(all, actions).next?.task.id).toBe(T3.id);
    expect(landing(all, actions, REVIEW_TASK_DEFAULT_FILTERS, true).next?.task.id).toBe(T2.id);
  });

  it("the status filter does not change the queue", () => {
    const actions = approve(T1.id);
    const open = landing(all, actions, { paperId: "P2", status: "open" });
    expect(open.next?.task.id).toBe(T3.id);
    expect(landing(all, actions, { paperId: "P2", status: "open" }, true).next?.task.id).toBe(T2.id);
    expect(ids(open.rows)).toEqual(DISPLAY_ORDER);
  });

  it("a task is in the state of the latest judgment on its item, by any member", () => {
    const t1 = (judgments: Judgment[]) => reviewTaskRows(tasks, all, judgments).find((row) => row.task.id === T1.id)!.progress;
    expect(t1([judgment(T1.item_key)])).toEqual({ cleared: true, clearedMembers: 3 });
    expect(t1([judgment(T1.item_key), judgment(T1.item_key, Provenance_Act.Rejected, "u2", "2026-07-14T00:00:00Z")])).toEqual({
      cleared: false,
      clearedMembers: 0,
    });
    expect(t1([judgment(T1.item_key, Provenance_Act.Rejected, "u2"), judgment(T1.item_key, Provenance_Act.Corrected)]).cleared).toBe(true);
  });
});

describe("decided history", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);

  it("lists every decided task in scope, both levels, in display order, with its latest judgment", () => {
    expect(decidedTaskHistory(landing(all).rows, [])).toEqual([]);
    const flagged = [
      ...approve(T3.id, T2.id),
      judgment(T3.item_key, Provenance_Act.Corrected, "u2", "2026-07-14T00:00:00Z"),
      judgment(U1.item_key, Provenance_Act.Rejected),
    ];
    const entries = decidedTaskHistory(landing(all, flagged).rows, flagged);
    expect(entries.map((e) => [e.row.task.id, e.state, e.userId, e.at])).toEqual([
      [T2.id, "approved", "u1", "2026-07-13T00:00:00Z"],
      [T3.id, "corrected", "u2", "2026-07-14T00:00:00Z"],
    ]);
    const p2Only = resolveReviewScope(fixtureIndex(), true, removedOf("P1", "P3"));
    expect(decidedTaskHistory(landing(p2Only, flagged).rows, flagged)).toEqual([]);
  });
});

describe("a run-wide item", () => {
  it("is decided in every paper that lists it by one judgment", () => {
    const runWide = (paper_id: string) => ({
      paper_id,
      fields: ["a"],
      task_list: [{ ...T4, id: reviewTaskId(paper_id, '["rule",1]'), item_key: '["rule",1]', members: [[0, 0]] as [number, number][] }],
    });
    const index = { run_id: RUN, papers: [runWide("P1"), runWide("P2")] };
    const rows = reviewTaskRows(reviewTasksFromIndex(index), resolveReviewScope(index, false, null), [
      judgment('["rule",1]'),
    ]);
    expect(rows.map((row) => [row.task.paperId, row.progress.cleared])).toEqual([
      ["P1", true],
      ["P2", true],
    ]);
  });
});

describe("the default list", () => {
  const flagged = (id: string, kind: string, selected: boolean, mandatory: boolean) => ({
    ...fixtureIndex().papers[0].task_list[0],
    id,
    kind,
    selected,
    mandatory,
  });
  const index = {
    run_id: RUN,
    papers: [
      {
        paper_id: "P1",
        fields: ["a", "b", "c"],
        task_list: [
          flagged("d-cand", "derived", false, false),
          flagged("i-cand", "inferred", false, false),
          flagged("d-sel", "derived", true, false),
          flagged("i-must", "inferred", true, true),
          flagged("i-sel", "inferred", true, false),
        ],
      },
    ],
  };
  const flaggedTasks = reviewTasksFromIndex(index);
  const scope = resolveReviewScope(index, false, null);
  const build = (showCandidates?: boolean) =>
    buildReviewLanding({
      tasks: flaggedTasks,
      scope,
      judgments: [],
      filters: REVIEW_TASK_DEFAULT_FILTERS,
      includeNonAmbiguous: true,
      showCandidates,
    });

  it("orders each kind mandatory, then selected, then candidates", () => {
    expect(flaggedTasks.map((t) => t.id)).toEqual(["i-must", "i-sel", "i-cand", "d-sel", "d-cand"]);
  });

  it("lists mandatory and selected tasks, and leaves candidates out of the list, counts and queue", () => {
    const landing = build();
    expect(ids(landing.rows)).toEqual(["i-must", "i-sel", "d-sel"]);
    expect(landing.panel.total).toBe(3);
  });

  it("lists the candidates last when shown", () => {
    expect(ids(build(true).rows)).toEqual(["i-must", "i-sel", "i-cand", "d-sel", "d-cand"]);
  });

  it("reads an index without the flags as selected", () => {
    expect(tasks.every((t) => t.selected && !t.mandatory)).toBe(true);
  });
});

describe("the whole the tasks to check are counted against", () => {
  it("is every item of the run, whether or not candidates are shown", () => {
    const many = Array.from({ length: 8000 }, (_, i): ReviewTask => ({ ...tasks[0]!, id: `p1 k${i}`, itemKey: `k${i}`, paperId: "p1", mandatory: i < 80, selected: i < 80 }));
    const scope = { paperIds: ["p1"], emptyApproved: false };
    const base = { tasks: many, scope, judgments: [], filters: REVIEW_TASK_DEFAULT_FILTERS, includeNonAmbiguous: false };
    expect(buildReviewLanding(base).whole).toBe(8000);
    expect(buildReviewLanding(base).toCheck).toBe(80);
    expect(buildReviewLanding({ ...base, showCandidates: true }).toCheck).toBe(80);
    expect(buildReviewLanding({ ...base, showCandidates: true }).whole).toBe(8000);
  });
});
