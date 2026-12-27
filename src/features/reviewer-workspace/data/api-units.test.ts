import { describe, expect, it } from "vitest";
import {
  ResultEvidence_Kind,
  Value_Kind,
  type Result,
  type ReviewItem,
  type ReviewSet,
  type Run,
  type Value,
} from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import {
  reviewIndexFromSets,
  reviewTaskId,
  reviewTasksFromSets as tasksIn,
} from "./api-units";

const terms = runTerms({ report: () => {} });
const reviewTasksFromSets = (paperId: string, sets: ReviewSet[], result: Result, run?: Run, given = terms) =>
  tasksIn(paperId, sets, result, run, given);

// Synthetic: two papers, P1 with rows r1 and r2, P2 with row s1.

const text = (t: string): Value => ({ kind: Value_Kind.Text, text: t, number: "", flag: false, missing: "" });

const result = (paperId: string, rows: Result["rows"], evidence: Result["evidence"] = []): Result => ({
  id: `result-${paperId}`,
  topicId: "T",
  runId: "R",
  paperId,
  schemaVersion: "1",
  evidence,
  rows,
});

const P1 = result(
  "P1",
  [
    { entity: "arm", key: "r1", parentKey: "", cells: [{ field: "dose", values: [text("5")], evidenceKeys: ["e1"], derivations: [] }] },
    {
      entity: "arm",
      key: "r2",
      parentKey: "",
      cells: [
        { field: "dose", values: [text("5")], evidenceKeys: ["e1"], derivations: [] },
        { field: "arm", values: [text("A")], evidenceKeys: ["e2"], derivations: [] },
      ],
    },
  ],
  [
    { key: "e1", kind: ResultEvidence_Kind.Quote, ref: "", at: "Methods", text: "q1" },
    { key: "e2", kind: ResultEvidence_Kind.Table, ref: "2", at: "row 1", text: "q2" },
  ]
);

const P2 = result("P2", [
  { entity: "arm", key: "s1", parentKey: "", cells: [{ field: "dose", values: [text("9")], evidenceKeys: [], derivations: [] }] },
]);

const item = (key: string, over: Partial<ReviewItem> = {}): ReviewItem => ({
  key,
  kind: "value",
  selected: false,
  contentSha256: "",
  mandatory: false,
  tier: "",
  seconds: 0,
  summary: `judge ${key}`,
  evidenceKeys: [],
  covers: [],
  ...over,
});

const set = (paperId: string, reviewItems: ReviewItem[]): ReviewSet => ({
  id: `set-${paperId || "run"}`,
  topicId: "T",
  runId: "R",
  paperId,
  reviewItems,
});

const SETS = [
  set("P1", [
    item("v", { covers: [{ rowKey: "r2", field: "dose" }, { rowKey: "r1", field: "dose" }], evidenceKeys: ["e1"] }),
    item("a", { kind: "atom", evidenceKeys: ["e2"] }),
    item("lost", { kind: "atom", evidenceKeys: ["nowhere"] }),
  ]),
  set("P2", [item("w", { covers: [{ rowKey: "s1", field: "dose" }] })]),
  set("", [
    item("rule", { kind: "rule", covers: [{ rowKey: "r1", field: "dose" }, { rowKey: "s1", field: "dose" }] }),
  ]),
];

const RESULTS = new Map([
  ["P1", P1],
  ["P2", P2],
]);

describe("reviewIndexFromSets", () => {
  const index = reviewIndexFromSets("R", SETS, RESULTS, terms);
  const p1 = index.papers.find((p) => p.paper_id === "P1")!;

  it("makes every item a task, selected or not, under its engine kind", () => {
    expect(p1.task_list.map((t) => [t.id, t.kind])).toEqual([
      [reviewTaskId("P1", "v"), "value"],
      [reviewTaskId("P1", "a"), "atom"],
      [reviewTaskId("P1", "rule"), "rule"],
    ]);
  });

  it("carries each item's selected and mandatory", () => {
    const flagged = [
      set("P3", [
        item("m", { mandatory: true, selected: true, covers: [{ rowKey: "p", field: "design" }] }),
        item("s", { selected: true, covers: [{ rowKey: "p", field: "design" }] }),
        item("c", { covers: [{ rowKey: "p", field: "design" }] }),
      ]),
    ];
    const p3 = result("P3", [{ entity: "study", key: "p", parentKey: "", cells: [{ field: "design", values: [text("RCT")], evidenceKeys: [], derivations: [] }] }]);
    const [paper] = reviewIndexFromSets("R", flagged, new Map([["P3", p3]]), terms).papers;
    expect(paper.task_list.map((t) => [t.selected, t.mandatory])).toEqual([
      [true, true],
      [true, false],
      [false, false],
    ]);
  });

  it("drops an item reaching no cell of the paper, so no task is empty", () => {
    expect(index.papers.flatMap((p) => p.task_list).every((t) => t.members.length > 0)).toBe(true);
  });

  it("maps covered cells to row indexes, rows ascending", () => {
    const v = p1.task_list[0];
    expect(v.members.map(([row, fi]) => [row, p1.fields[fi]])).toEqual([
      [0, "dose"],
      [1, "dose"],
    ]);
    expect(v.question_count).toBe(1);
    expect(v.source_line).toBe("Methods");
  });

  it("takes an uncovering item's members from the cells citing its evidence", () => {
    const a = p1.task_list[1];
    expect(a.members.map(([row, fi]) => [row, p1.fields[fi]])).toEqual([[1, "arm"]]);
  });

  it("makes a run-wide item a task in each paper it covers, on that paper's rows only", () => {
    const p2 = index.papers.find((p) => p.paper_id === "P2")!;
    expect(p2.task_list.map((t) => t.id)).toEqual([reviewTaskId("P2", "w"), reviewTaskId("P2", "rule")]);
    expect(p2.task_list.map((t) => t.item_key)).toEqual(["w", "rule"]);
    expect(p1.task_list[2].members).toEqual([[0, 0]]);
  });

  it("leaves out a paper whose result is not read", () => {
    expect(reviewIndexFromSets("R", SETS, new Map([["P2", P2]]), terms).papers.map((p) => p.paper_id)).toEqual(["P2"]);
  });
});

describe("reviewTasksFromSets", () => {
  const doc = reviewTasksFromSets("P1", SETS, P1);

  it("titles a task by the paper's words for it, else the fields it covers, else its kind's words, never its key", () => {
    const shade = { rowKey: "b1", field: "colour_batch.shade" };
    const batch = result("P9", [{ entity: "colour_batch", key: "b1", parentKey: "", cells: [{ field: shade.field, values: [text("red")], evidenceKeys: ["e1"], derivations: [] }] }], [{ key: "e1", kind: ResultEvidence_Kind.Quote, ref: "", at: "", text: "q" }]);
    const sets = [
      set("P9", [
        item('["colour","crimson"]', { kind: "low_confidence", summary: "", covers: [shade] }),
        item("said", { summary: "shade as printed", covers: [shade] }),
        item("bare", { kind: "rule", summary: "", evidenceKeys: ["e1"] }),
      ]),
      set("", [item("wide", { kind: "rule", summary: "", covers: [shade, { rowKey: "elsewhere", field: "colour_batch.tone" }] })]),
    ];
    const titles = (tasks: { title: string }[]) => tasks.map((t) => t.title);
    const expected = ["shade", "shade as printed", "Rule", "shade, colour batch.tone"];
    expect(titles(reviewIndexFromSets("R", sets, new Map([["P9", batch]]), terms).papers[0].task_list)).toEqual(expected);
    expect(titles(reviewTasksFromSets("P9", sets, batch).tasks)).toEqual(expected);
  });

  it("holds a task for each task of the index, by the same ids", () => {
    const index = reviewIndexFromSets("R", SETS, RESULTS, terms);
    expect(doc.tasks.map((t) => t.id)).toEqual(index.papers[0].task_list.map((t) => t.id));
  });

  it("asks a question per field, with the cells' values and evidence", () => {
    const [question] = doc.tasks[0].questions;
    expect(question).toEqual({
      field: "dose",
      entity: "arm",
      value_text: "5",
      values: [{ field: "dose", value: "5", sources: [0], rows: [0, 1], cell: text("5") }],
    });
    expect(doc.tasks[0].citations.map((c) => [c.label, c.quote, c.source])).toEqual([["Quote", "q1", 0]]);
  });

  it("keeps each row's paper and each piece of evidence as a source", () => {
    expect(doc.rows).toEqual({ "0": { document_id: "P1" }, "1": { document_id: "P1" } });
    expect(doc.evidence.sources[1]).toEqual({ key: "e2", kind: "Table", quote: "q2", location: "Table 2, row 1", ref: "2", at: "row 1" });
  });
});

describe("a parent row's cell", () => {
  const P3 = result("P3", [
    { entity: "study", key: "p", parentKey: "", cells: [{ field: "design", values: [text("RCT")], evidenceKeys: [], derivations: [] }] },
    { entity: "arm", key: "c1", parentKey: "p", cells: [] },
    { entity: "arm", key: "c2", parentKey: "p", cells: [] },
  ]);
  const sets = [set("P3", [item("d", { covers: [{ rowKey: "p", field: "design" }] })])];

  it("is a member on every row beneath it, as the Data page shows it", () => {
    const [task] = reviewIndexFromSets("R", sets, new Map([["P3", P3]]), terms).papers[0].task_list;
    expect(task.members).toEqual([
      [0, 0],
      [1, 0],
    ]);
    const [question] = reviewTasksFromSets("P3", sets, P3).tasks[0].questions;
    expect(question.values).toEqual([{ field: "design", value: "RCT", sources: [], rows: [0, 1], cell: text("RCT") }]);
  });
});

describe("a cell's rules", () => {
  // The cell cites nothing itself; a rule behind it used the passage.
  const ruled = { field: "dose", values: [text("5")], evidenceKeys: [], derivations: [{ rule: "total_from_arms", version: "1", fields: ["n", "arms"], evidenceKeys: ["e1"] }] } as unknown as Result["rows"][number]["cells"][number];
  const P4 = result("P4", [{ entity: "arm", key: "r1", parentKey: "", cells: [ruled] }], [{ key: "e1", kind: ResultEvidence_Kind.Quote, ref: "", at: "Methods", text: "q1" }]);
  const sets = [set("P4", [item("v", { covers: [{ rowKey: "r1", field: "dose" }] }), item("a", { kind: "atom", evidenceKeys: ["e1"] })])];

  it("gives a question the passages of the cell's rules as its sources", () => {
    const [task] = reviewTasksFromSets("P4", sets, P4).tasks;
    expect(task.questions[0].values[0].sources).toEqual([0]);
    expect(task.citations.map((c) => c.quote)).toEqual(["q1"]);
  });

  it("gives a value its rules, with the passages as the document's own sources, and whether the paper prints it", () => {
    const run = { id: "R", frames: [{ version: "s1", entities: [{ name: "arm", fields: [{ name: "dose", mode: "stated" }] }] }] } as unknown as Run;
    const doc = reviewTasksFromSets("P4", sets, { ...P4, schemaVersion: "s1" }, run);
    const rules = doc.tasks[0].questions[0].values[0].rules!;
    expect(rules.groups).toEqual([{ rowIndexes: [0], rules: [{ rule: "total_from_arms", version: "1", fields: ["n", "arms"], passages: [doc.evidence.sources[0]] }] }]);
    expect(rules.withoutRules).toEqual([]);
    expect(rules.stated).toBe(true);
    expect(reviewTasksFromSets("P4", sets, P4).tasks[0].questions[0].values[0].rules!.stated).toBeUndefined();
  });

  it("holds the present value of each column a rule names, leaving out one the row lacks", () => {
    const withN = result("P6", [{ entity: "arm", key: "r1", parentKey: "", cells: [ruled, { field: "n", values: [text("40")], evidenceKeys: [], derivations: [] }] }], [{ key: "e1", kind: ResultEvidence_Kind.Quote, ref: "", at: "Methods", text: "q1" }]);
    const doc = reviewTasksFromSets("P6", [set("P6", [item("v", { covers: [{ rowKey: "r1", field: "dose" }] })])], withN);
    expect(doc.tasks[0].questions[0].values[0].rules!.columns).toEqual({ n: "40" });
  });

  it("carries the version a migration set a value at, even where no rule names it", () => {
    const migrated = result("P7", [{ entity: "arm", key: "r1", parentKey: "", cells: [{ field: "dose", values: [text("5")], evidenceKeys: [], derivations: [], migration: { version: "s002" } }] }], []);
    const rules = reviewTasksFromSets("P7", [set("P7", [item("v", { covers: [{ rowKey: "r1", field: "dose" }] })])], migrated).tasks[0].questions[0].values[0].rules!;
    expect(rules.migration).toBe("s002");
    expect(rules.groups).toEqual([]);
  });

  it("leaves out the migration of a cell that cites a passage of its own", () => {
    const cited = result("P8", [{ entity: "arm", key: "r1", parentKey: "", cells: [{ field: "dose", values: [text("5")], evidenceKeys: ["e1"], derivations: [], migration: { version: "s002" } }] }], [{ key: "e1", kind: ResultEvidence_Kind.Quote, ref: "", at: "Methods", text: "q1" }]);
    expect(reviewTasksFromSets("P8", [set("P8", [item("v", { covers: [{ rowKey: "r1", field: "dose" }] })])], cited).tasks[0].questions[0].values[0].rules).toBeUndefined();
  });

  it("leaves a value no cell names a rule for without rules", () => {
    const bare = result("P5", [{ entity: "arm", key: "r1", parentKey: "", cells: [{ field: "dose", values: [text("5")], evidenceKeys: [], derivations: [] }] }], []);
    expect(reviewTasksFromSets("P5", [set("P5", [item("v", { covers: [{ rowKey: "r1", field: "dose" }] })])], bare).tasks[0].questions[0].values[0].rules).toBeUndefined();
  });

  it("takes an uncovering item's members only from the cells that cite its evidence, not from cells whose rules used it", () => {
    const [, atom] = reviewIndexFromSets("R", sets, new Map([["P4", P4]]), terms).papers[0].task_list;
    expect(atom).toBeUndefined();
  });
});

describe("a review task's values", () => {
  it("read through the run's terms: a retired entry shows as the one that replaced it", () => {
    const colours = runTerms({
      vocabularies: [{ name: "colour", entries: [{ id: "scarlet", label: "Scarlet" }], retired: [{ oldId: "crimson", reason: "merged", replacedBy: "scarlet" }] }],
    });
    const crimson: Value = { kind: Value_Kind.Term, text: "", number: "", flag: false, missing: "", term: { vocabulary: "colour", id: "crimson", printed: "" } };
    const row = { entity: "colour_batch", key: "c1", parentKey: "", cells: [{ field: "colour", values: [crimson], evidenceKeys: [], derivations: [] }] };
    const doc = reviewTasksFromSets("P9", [set("P9", [item("v", { covers: [{ rowKey: "c1", field: "colour" }] })])], result("P9", [row]), undefined, colours);
    expect(doc.tasks[0].questions[0].values[0].value).toBe("Scarlet");
  });
});
