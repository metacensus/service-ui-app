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
  sortDecidedNewest,
  filterReviewTaskRows,
  nextUndecidedTask,
  resolveReviewScope,
  REVIEW_TASK_DEFAULT_FILTERS,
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
  filters: ReviewTaskFilters = EVERY
) {
  return buildReviewLanding({ tasks, scope, judgments, filters });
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
    expect([t1.kind, t1.questionCount, t1.fieldCount]).toEqual(["inferred", 2, 2]);
  });
});

const EVERY: ReviewTaskFilters = { paperId: "all", kind: "all", status: "all" };

describe("scope: only approved papers' tasks enter the queue, panel and sections", () => {
  it("only approved papers' tasks enter the queue, stats and sections; filters apply after scope", () => {
    const scope = resolveReviewScope(fixtureIndex(), true, removedOf("P2"));
    expect(scope).toEqual({ paperIds: ["P1", "P3"], emptyApproved: false });

    const view = landing(scope);
    expect(papersOf(view.rows)).toEqual(["P1", "P3"]);
    expect(ids(view.rows)).toEqual([T1.id, T2.id, T3.id, T4.id, V1.id]);
    expect(view.panel.total).toBe(5);
    expect(view.list.every((r) => r.task.paperId !== "P2")).toBe(true);
    expect(view.next?.task.id).toBe(T1.id);

    // Filters narrow the listed tasks after scope; the queue and panel keep the scope.
    const listedPerKind = (v: typeof view) => v.kinds.map((k) => v.list.filter((r) => r.task.kind === k).length);
    const filtered = landing(scope, [], { paperId: "P3", kind: "all", status: "all" });
    expect(listedPerKind(filtered)).toEqual([0, 0, 1]);
    expect(filtered.rows).toHaveLength(5);
    expect(filtered.panel).toEqual(view.panel);
    // A filter naming a paper out of scope lists nothing: it never widens scope.
    expect(listedPerKind(landing(scope, [], { paperId: "P2", kind: "all", status: "all" }))).toEqual([0, 0, 0]);
  });
});

describe("scope: turning approved papers only off and on changes no removal or decision", () => {
  it("off gives every index paper with the filters kept; on restores the approved ones; nothing is written", () => {
    const removed = removedOf("P1", "P3");
    const actions = approve(U1.id);
    const before = JSON.parse(JSON.stringify({ removed: [...removed], actions }));
    const filters: ReviewTaskFilters = { paperId: "all", kind: "all", status: "open" };

    const on = landing(resolveReviewScope(fixtureIndex(), true, removed), actions, filters);
    const off = landing(resolveReviewScope(fixtureIndex(), false, removed), actions, filters);
    const onAgain = landing(resolveReviewScope(fixtureIndex(), true, removed), actions, filters);

    expect(papersOf(on.rows)).toEqual(["P2"]);
    expect(off.scope).toEqual({ paperIds: ["P1", "P2", "P3"], emptyApproved: false });
    expect(off.rows).toHaveLength(7);
    // The status filter still applies with the toggle off: U1 is decided, so not listed.
    const listed = (v: typeof off) => v.list;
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
    expect(view.list).toEqual([]);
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

describe("the panel counts every task in scope", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);

  it("counts every task", () => {
    const actions = approve(T2.id, U1.id);
    expect(landing(all, actions).panel).toMatchObject({
      made: 2,
      total: 7,
      remaining: 5,
      allDecided: false,
    });
  });

  it("panel counts ignore the filters", () => {
    const rows = reviewTaskRows(tasks, all, []);
    const listed = filterReviewTaskRows(rows, { paperId: "P1", kind: "all", status: "decided" });
    expect(listed).toEqual([]);
    expect(computeReviewPanelStats(rows, all).total).toBe(7);
  });
});

describe("the kind filter and the default status", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);

  it("a run opens on its open tasks, every kind and paper", () => {
    expect(REVIEW_TASK_DEFAULT_FILTERS).toEqual({ paperId: "all", kind: "all", status: "open" });
    const view = landing(all, approve(T2.id, U1.id), REVIEW_TASK_DEFAULT_FILTERS);
    expect(view.list.some((r) => r.progress.cleared)).toBe(false);
    expect(view.list).toHaveLength(5);
    expect(view.kinds).toEqual(["inferred", "derived", "verbatim"]);
  });

  it("a kind narrows the list and nothing else", () => {
    const view = landing(all, approve(T2.id, U1.id), { paperId: "all", kind: "derived", status: "all" });
    expect(view.list.every((r) => r.task.kind === "derived")).toBe(true);
    expect(view.list).toHaveLength(3);
    expect(view.panel.total).toBe(7);
  });

  it("the list keeps Start next's order, so its first open row is the next task", () => {
    const view = landing(all, approve(T1.id), REVIEW_TASK_DEFAULT_FILTERS);
    expect(view.list[0]!.task.id).toBe(view.next!.task.id);
  });
});

describe("completion: every task decided", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);

  it("is complete only when every task is decided", () => {
    const actions = approve(T1.id, T3.id, U1.id);
    const partial = landing(all, actions);
    expect(partial.panel).toMatchObject({ made: 3, total: 7, remaining: 4, allDecided: false });
    expect(partial.next?.task.id).toBe(T2.id);

    const every = [...actions, ...approve(T2.id, U2.id, T4.id, V1.id)];
    const done = landing(all, every);
    expect(done.panel).toMatchObject({ made: 7, total: 7, remaining: 0, allDecided: true });
    expect(done.next).toBeNull();
  });

  it("a non-empty scope whose papers have no tasks is all decided", () => {
    const noTasks = { run_id: RUN, papers: [{ paper_id: "P1", fields: [], task_list: [] }] };
    const view = buildReviewLanding({
      tasks: reviewTasksFromIndex(noTasks),
      scope: resolveReviewScope(noTasks, false, null),
      judgments: [],
      filters: REVIEW_TASK_DEFAULT_FILTERS,
    });
    expect(view.panel).toMatchObject({ made: 0, total: 0, allDecided: true });
    expect(view.next).toBeNull();
  });

  it("an empty scope is not all decided", () => {
    const empty = resolveReviewScope(fixtureIndex(), true, removedOf("P1", "P2", "P3"));
    expect(landing(empty).panel).toMatchObject({ made: 0, total: 0, allDecided: false });
  });

  it("a flag leaves the task open, so the scope is not complete", () => {
    const flagged = [...approve(T1.id, U1.id), judgment(T3.item_key, Provenance_Act.Rejected)];
    const view = landing(all, flagged);
    expect(view.panel).toMatchObject({ made: 2, total: 7, allDecided: false });
    expect(view.next?.task.id).toBe(T2.id);
  });
});

describe("the queue, in display order", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);

  it("next-undecided walks display order across kinds, skipping decided tasks", () => {
    const rows = reviewTaskRows(tasks, all, approve(T1.id, T3.id));
    expect(nextUndecidedTask(rows)?.task.id).toBe(T2.id);
    expect(nextUndecidedTask(rows, T2.id)?.task.id).toBe(U2.id);
    expect(nextUndecidedTask(rows, U2.id)?.task.id).toBe(U1.id); // T3 is decided
    expect(nextUndecidedTask(rows, U1.id)?.task.id).toBe(T4.id);
    expect(nextUndecidedTask(rows, V1.id)).toBeNull(); // the last: no wrap-around
    expect(nextUndecidedTask(rows, "not-in-scope")?.task.id).toBe(T2.id);
  });

  it("the landing's next is the first undecided task", () => {
    expect(landing(all, approve(T1.id)).next?.task.id).toBe(T2.id);
  });

  it("the status filter does not change the queue", () => {
    const open = landing(all, approve(T1.id), { paperId: "P2", kind: "all", status: "open" });
    expect(open.next?.task.id).toBe(T2.id);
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

describe("decided tasks", () => {
  const all = resolveReviewScope(fixtureIndex(), false, null);
  const decided: ReviewTaskFilters = { paperId: "all", kind: "all", status: "decided" };

  it("carry their latest judgment, and none while open", () => {
    expect(landing(all).rows.every((r) => r.decision === null)).toBe(true);
    const flagged = [
      ...approve(T3.id, T2.id),
      judgment(T3.item_key, Provenance_Act.Corrected, "u2", "2026-07-14T00:00:00Z"),
      judgment(U1.item_key, Provenance_Act.Rejected),
    ];
    const view = landing(all, flagged, decided);
    expect(view.list.map((r) => [r.task.id, r.decision])).toEqual([
      [T3.id, { state: "corrected", userId: "u2", at: "2026-07-14T00:00:00Z" }],
      [T2.id, { state: "approved", userId: "u1", at: "2026-07-13T00:00:00Z" }],
    ]);
  });

  it("list newest first under the Decided status, in queue order otherwise", () => {
    const actions = [
      judgment(T1.item_key, Provenance_Act.Confirmed, "u1", "2026-07-10T00:00:00Z"),
      judgment(T2.item_key, Provenance_Act.Confirmed, "u1", "2026-07-12T00:00:00Z"),
      judgment(T3.item_key, Provenance_Act.Confirmed, "u1", "2026-07-11T00:00:00Z"),
    ];
    expect(ids(landing(all, actions, decided).list)).toEqual([T2.id, T3.id, T1.id]);
    expect(ids(landing(all, actions, { ...decided, status: "all" }).list)).toEqual(DISPLAY_ORDER);
    expect(ids(sortDecidedNewest(landing(all, actions, decided).list))).toEqual([T2.id, T3.id, T1.id]);
  });

  it("narrow by kind as well", () => {
    const actions = approve(T1.id, T3.id);
    expect(ids(landing(all, actions, { ...decided, kind: "derived" }).list)).toEqual([T3.id]);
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

describe("the candidates the toggle adds", () => {
  it("count the unselected tasks in scope, whether or not they are shown", () => {
    const many = Array.from({ length: 8000 }, (_, i): ReviewTask => ({ ...tasks[0]!, id: `p1 k${i}`, itemKey: `k${i}`, paperId: "p1", mandatory: i < 80, selected: i < 80 }));
    const scope = { paperIds: ["p1"], emptyApproved: false };
    const base = { tasks: many, scope, judgments: [], filters: REVIEW_TASK_DEFAULT_FILTERS };
    expect(buildReviewLanding(base).candidates).toBe(7920);
    expect(buildReviewLanding(base).panel.total).toBe(80);
    expect(buildReviewLanding({ ...base, showCandidates: true }).candidates).toBe(7920);
    expect(buildReviewLanding({ ...base, showCandidates: true }).panel.total).toBe(8000);
  });
});

describe("the order across kinds", () => {
  it("groups by kind first, so a required task of a later kind follows a selected task of an earlier one", () => {
    const first = kindsOf(tasks)[0];
    const later = kindsOf(tasks).at(-1)!;
    const mk = (id: string, kind: string, mandatory: boolean) => ({
      id,
      item_key: id,
      kind,
      title: id,
      source_line: "",
      question_count: 1,
      members: [[0, 0]],
      selected: true,
      mandatory,
    });
    const index = JSON.parse(
      JSON.stringify({
        run_id: RUN,
        papers: [{ paper_id: "P1", fields: ["a"], task_list: [mk("late-required", later, true), mk("early-selected", first, false)] }],
      })
    );
    expect(reviewTasksFromIndex(index).map((t) => t.id)).toEqual(["early-selected", "late-required"]);
  });
});
