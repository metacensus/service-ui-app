import {
  RunPaper_Outcome,
  Value_Kind,
  VocabularyEntry_Status,
  type Result,
  type ResultCell,
  type Run,
  type RunFrame_Field,
  type Value,
  type Vocabulary,
} from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/apiClient", () => ({ apiClient: {}, is4xx: () => false }));

import { frameSummaryOf, openReads, reportedFormsOf, RESULT_READS, schemaFramesOf, schemaGroupsOf, TOP_N } from "./api-schema";

const field = (name: string, over: Partial<RunFrame_Field> = {}): RunFrame_Field => ({
  name,
  type: "string",
  description: "",
  mode: "stated",
  required: false,
  vocabulary: "",
  printedField: "",
  missingReasons: [],
  ...over,
});

const run: Run = {
  id: "run-1",
  topicId: "topic-1",
  userId: "user-1",
  name: "synthetic",
  roles: [],
  papers: ["p1", "p2"].map((paperId) => ({
    paperId,
    publicationFileId: "",
    inputSha256: "",
    outcome: RunPaper_Outcome.Extracted,
    reason: "",
    pins: [],
  })),
  pins: [],
  frames: [
    { version: "s001", sha256: "sha256:a1", entities: [] },
    {
      version: "s002",
      sha256: "sha256:b2",
      entities: [
        {
          name: "arm",
          parent: "",
          key: ["label"],
          fields: [
            field("label", { required: true, description: "The arm's name." }),
            field("colour", { vocabulary: "arm.colour" }),
            field("size", { type: "number" }),
          ],
        },
        { name: "dose", parent: "arm", key: [], fields: [field("label"), field("amount", { type: "quantity" })] },
      ],
    },
  ],
};

const latest = run.frames[1]!;

const vocabularies: Vocabulary[] = [
  {
    id: "voc-1",
    topicId: "topic-1",
    runId: "run-1",
    name: "arm.colour",
    version: "v001",
    sha256: "",
    closed: true,
    authority: "",
    entries: [
      {
        id: "c1",
        label: "Red",
        status: VocabularyEntry_Status.Active,
        scope: "",
        excludes: "",
        aliases: [],
        broader: "",
        components: [],
        attributes: [],
      },
    ],
    retired: [],
  },
];

const value = (kind: Value_Kind, over: Partial<Value> = {}): Value => ({
  kind,
  text: "",
  number: "",
  flag: false,
  missing: "",
  ...over,
});
const text = (t: string) => value(Value_Kind.Text, { text: t });
const number = (n: string) => value(Value_Kind.Number, { number: n });
const term = (id: string, printed = "") =>
  value(Value_Kind.Term, { term: { vocabulary: "arm.colour", id, printed } });
const missing = value(Value_Kind.Missing, { missing: "not_reported" });
const cell = (f: string, ...values: Value[]): ResultCell => ({ field: f, values, evidenceKeys: [], derivations: [] });

const result = (paperId: string, rows: Result["rows"]): Result => ({
  id: `result-${paperId}`,
  topicId: "topic-1",
  runId: "run-1",
  paperId,
  schemaVersion: "s002",
  evidence: [],
  rows,
});

const results = [
  result("p1", [
    { entity: "arm", key: "a1", parentKey: "", cells: [cell("label", text("A")), cell("colour", term("c1")), cell("size", number("4"))] },
    { entity: "arm", key: "a2", parentKey: "", cells: [cell("label", text("B")), cell("colour", term("c1")), cell("size", missing)] },
    {
      entity: "dose",
      key: "d1",
      parentKey: "a1",
      cells: [cell("amount", value(Value_Kind.Quantity, { quantity: { asPrinted: "2.5 mg", scale: "", value: "2.5" } }))],
    },
  ]),
  result("p2", [
    { entity: "arm", key: "a3", parentKey: "", cells: [cell("label", text("A")), cell("colour", term("", "Blue")), cell("size", number("10"))] },
  ]),
];

const termsOf = (held: Vocabulary[]) => runTerms({ vocabularies: held });

const byName = (summary: ReturnType<typeof frameSummaryOf>) =>
  Object.fromEntries(summary.fields.map((f) => [f.name, f]));

describe("frameSummaryOf", () => {
  it("reads the latest frame's fields, qualifying a name two entities share", () => {
    const summary = frameSummaryOf(latest, [], termsOf([]));
    expect(summary.top_n).toBe(TOP_N);
    expect(summary.fields.map((f) => f.name)).toEqual(["arm.label", "colour", "size", "dose.label", "amount"]);
    expect(summary.field_count).toBe(5);
    expect(byName(summary)["arm.label"]).toMatchObject({
      type: "string",
      required: true,
      identity_dimension: true,
      description: "The arm's name.",
    });
    expect(byName(summary).colour).toMatchObject({ identity_dimension: false, description: null });
  });

  it("gives every field empty counts before any result is read", () => {
    for (const f of frameSummaryOf(latest, [], termsOf([])).fields)
      expect(f).toMatchObject({ total_count: 0, non_null_count: 0, fill_rate: 0, distinct_values: 0, top_values: [] });
  });

  it("counts fill over each entity's rows, a missing value as unfilled", () => {
    const size = byName(frameSummaryOf(latest, results, termsOf(vocabularies))).size;
    expect(size).toMatchObject({ total_count: 3, non_null_count: 2, papers_populating: 2, distinct_values: 2 });
    expect(size.fill_rate).toBeCloseTo(2 / 3);
    expect(size.numeric).toEqual({ min: 4, max: 10, count_non_null: 2 });
  });

  it("counts a term as printed, never by its id, when the vocabularies could not be read", () => {
    const rows = [
      { entity: "arm", key: "a1", parentKey: "", cells: [cell("colour", term("c1", "red"), term("c1", "Red"), term("", "Blue"))] },
    ];
    expect(byName(frameSummaryOf(latest, [result("p1", rows)], runTerms({}))).colour).toMatchObject({
      distinct_values: 3,
      top_values: [
        { value: "Blue", count: 1 },
        { value: "red", count: 1 },
        { value: "Red", count: 1 },
      ],
    });
  });

  it("shows a term by its entry's label, or as printed when pending", () => {
    expect(byName(frameSummaryOf(latest, results, termsOf(vocabularies))).colour.top_values).toEqual([
      { value: "Red", count: 2 },
      { value: "Blue", count: 1 },
    ]);
  });

  it("counts a retired id under its replacement's label", () => {
    const retired = [{ ...vocabularies[0], retired: [{ oldId: "c0", reason: "duplicate", version: "v001", replacedBy: "c1", consider: [], targetField: "", migrationRule: "" }] }];
    const rows = [{ entity: "arm", key: "a1", parentKey: "", cells: [cell("colour", term("c0", "scarlet"), term("c1", "red"))] }];
    expect(byName(frameSummaryOf(latest, [result("p1", rows)], termsOf(retired))).colour).toMatchObject({
      distinct_values: 1,
      top_values: [{ value: "Red", count: 2 }],
    });
  });

  it("shows a quantity as printed and counts its value", () => {
    expect(byName(frameSummaryOf(latest, results, termsOf(vocabularies))).amount).toMatchObject({
      top_values: [{ value: "2.5 mg", count: 1 }],
      numeric: { min: 2.5, max: 2.5, count_non_null: 1 },
    });
  });

  it("orders top values by count, then value, and keeps TOP_N", () => {
    const rows = Array.from({ length: TOP_N + 2 }, (_, i) => ({
      entity: "arm",
      key: `r${i}`,
      parentKey: "",
      cells: [cell("label", text(i < 2 ? "zz" : `v${String(i).padStart(2, "0")}`))],
    }));
    const top = byName(frameSummaryOf(latest, [result("p1", rows)], termsOf([])))["arm.label"].top_values!;
    expect(top).toHaveLength(TOP_N);
    expect(top[0]).toEqual({ value: "zz", count: 2 });
    expect(top[1]).toEqual({ value: "v02", count: 1 });
  });
});

describe("schemaFramesOf", () => {
  const arm = { name: "arm", parent: "", key: ["label"], fields: [field("label"), field("size", { type: "number" })] };
  const dose = { name: "dose", parent: "arm", key: [], fields: [field("amount", { type: "quantity" })] };
  const adopted: Run = {
    ...run,
    papers: ["p1", "p2", "p3"].map((paperId) => ({ ...run.papers[0]!, paperId })),
    frames: [
      { version: "s001", sha256: "sha256:11fa67f9aa", entities: [arm] },
      { version: "s002", sha256: "sha256:3f9a1c7e55", entities: [arm, dose] },
    ],
  };
  const under = (version: string, paperId: string, rows: Result["rows"]): Result => ({ ...result(paperId, rows), schemaVersion: version });
  const armRow = (key: string) => ({ entity: "arm", key, parentKey: "", cells: [cell("label", text(key)), cell("size", number("4"))] });
  const doseRow = (key: string) => ({ entity: "dose", key, parentKey: "a1", cells: [cell("amount", value(Value_Kind.Quantity, { quantity: { asPrinted: "1 mg", scale: "", value: "1" } }))] });
  const summaries = [
    { id: "r1", paperId: "p1", schemaVersion: "s001", rows: 2 },
    { id: "r2", paperId: "p2", schemaVersion: "s002", rows: 3 },
    { id: "r3", paperId: "p3", schemaVersion: "s002", rows: 2 },
  ].map((summary) => ({ ...summary, recorded: "" }));
  const results = [
    under("s001", "p1", [armRow("a1"), armRow("a2")]),
    under("s002", "p2", [armRow("a1"), doseRow("d1"), doseRow("d2")]),
    under("s002", "p3", [armRow("a1"), doseRow("d1")]),
  ];
  const read = schemaFramesOf(adopted, summaries, results, [], termsOf([]));
  const sizeOf = (index: number) => byName(read.frames[index]!.summary).size!;

  it("keeps a frame for each schema the run adopted, by digest, in the order adopted", () => {
    expect(read.frames.map((f) => [f.sha256, f.version])).toEqual([
      ["sha256:11fa67f9aa", "s001"],
      ["sha256:3f9a1c7e55", "s002"],
    ]);
  });

  it("counts each result's rows under the frame its version names", () => {
    expect(sizeOf(0)).toMatchObject({ total_count: 2, non_null_count: 2, papers_populating: 1 });
    expect(sizeOf(1)).toMatchObject({ total_count: 2, non_null_count: 2, papers_populating: 2 });
    expect(byName(read.frames[0]!.summary).amount).toBeUndefined();
    expect(byName(read.frames[1]!.summary).amount).toMatchObject({ total_count: 3, non_null_count: 3, papers_populating: 2 });
  });

  it("keeps each frame's entities as the contract gives them", () => {
    expect(read.frames.map((f) => f.entities)).toEqual(adopted.frames.map((f) => f.entities));
  });

  it("keeps each frame's results read so far, those naming its version", () => {
    expect(read.frames.map((f) => f.results.map((r) => r.paperId))).toEqual([["p1"], ["p2", "p3"]]);
    expect(schemaFramesOf(adopted, summaries, [], [], termsOf([])).frames.map((f) => f.results)).toEqual([[], []]);
  });

  it("carries the run's terms: a retired id settles on the end of the replacement chain, and one with none on no entry", () => {
    const retired = (oldId: string, replacedBy: string) => ({ oldId, reason: "duplicate", version: "v001", replacedBy, consider: [], targetField: "", migrationRule: "" });
    const vocabulary = { ...vocabularies[0], name: "colour", entries: [{ ...vocabularies[0].entries[0], id: "c2" }], retired: [retired("c0", "c1"), retired("c1", "c2"), retired("gone", "")] };
    const { terms } = schemaFramesOf(adopted, summaries, [], [vocabulary], termsOf([vocabulary])).frames[0]!;
    expect(terms.entry("colour", "c0").id).toBe("c2");
    expect(terms.entry("colour", "gone").id).toBe("");
    expect(terms.entry("colour", "gone").text).not.toBe("gone");
  });

  it("lists the papers each frame holds from the result list, before any result is read", () => {
    expect(schemaFramesOf(adopted, summaries, [], [], termsOf([])).frames.map((f) => f.paperIds)).toEqual([["p1"], ["p2", "p3"]]);
  });

  it("groups each frame by its own entities", () => {
    expect(read.frames.map((f) => f.groups.map((g) => g.name))).toEqual([["arm"], ["arm", "dose"]]);
  });

  it("counts what no schema of the run accounts for", () => {
    const stray = schemaFramesOf(
      adopted,
      [...summaries, { id: "r4", paperId: "p4", schemaVersion: "s009", recorded: "", rows: 1 }],
      [...results, under("s001", "p5", [doseRow("d9")]), under("s009", "p4", [armRow("a1")])],
      [],
      termsOf([])
    ).stray;
    expect(stray).toEqual({ results: 1, rows: 1 });
    expect(read.stray).toEqual({ results: 0, rows: 0 });
  });
});

describe("schemaGroupsOf", () => {
  it("makes a group of each entity of the latest frame, titled, its fields by summary name, and its vocabularies' entries with the fields holding them", () => {
    expect(schemaGroupsOf(run, vocabularies)).toEqual([
      {
        name: "arm",
        title: "arm",
        depth: 0,
        fields: ["arm.label", "colour", "size"],
        vocabularies: ["arm.colour"],
        labels: [{ vocabulary: "arm.colour", id: "c1", label: "Red", aliases: [], fields: ["colour"] }],
      },
      { name: "dose", title: "dose", depth: 1, fields: ["dose.label", "amount"], vocabularies: [], labels: [] },
    ]);
  });

  it("names a vocabulary the run does not serve, with no entries", () => {
    const [arm] = schemaGroupsOf(run, []);
    expect(arm).toMatchObject({ vocabularies: ["arm.colour"], labels: [] });
  });

  it("has no groups for a run without frames", () => {
    expect(schemaGroupsOf({ ...run, frames: [] }, vocabularies)).toEqual([]);
  });

  type Entity = Run["frames"][number]["entities"][number];
  const entity = (name: string, parent: string): Entity => ({ name, parent, key: [], fields: [] });
  const framed = (...entities: Entity[]): Run => ({
    ...run,
    frames: [{ version: "s", sha256: "", entities }],
  });

  it("follows each parent with its descendants, siblings in the frame's order", () => {
    const groups = schemaGroupsOf(
      framed(entity("study_arm", ""), entity("outcome", "dose"), entity("dose", "study_arm"), entity("site", ""), entity("visit", "study_arm")),
      []
    );
    expect(groups.map((g) => [g.name, g.title, g.depth])).toEqual([
      ["study_arm", "study arm", 0],
      ["dose", "dose", 1],
      ["outcome", "outcome", 2],
      ["visit", "visit", 1],
      ["site", "site", 0],
    ]);
  });

  it("makes a root of an entity whose parent is not in the frame", () => {
    const groups = schemaGroupsOf(framed(entity("dose", "gone"), entity("note", "dose")), []);
    expect(groups.map((g) => [g.name, g.depth])).toEqual([
      ["dose", 0],
      ["note", 1],
    ]);
  });

  it("makes a root of each entity in a parent cycle, once, in the frame's order", () => {
    const groups = schemaGroupsOf(
      framed(entity("self", "self"), entity("a", "b"), entity("b", "a"), entity("tail", "b"), entity("top", "")),
      []
    );
    expect(groups.map((g) => [g.name, g.depth])).toEqual([
      ["top", 0],
      ["self", 0],
      ["a", 0],
      ["b", 1],
      ["tail", 2],
    ]);
  });

  it("lists the fields of an entity that hold a vocabulary, by the names a row gives them", () => {
    const held = framed({
      name: "arm",
      parent: "",
      key: [],
      fields: [field("colour", { vocabulary: "arm.colour" }), field("tint", { vocabulary: "arm.colour" }), field("size")],
    });
    expect(schemaGroupsOf(held, vocabularies)[0].labels).toEqual([
      { vocabulary: "arm.colour", id: "c1", label: "Red", aliases: [], fields: ["colour", "tint"] },
    ]);
  });

  it("reads every frame the run adopted: a vocabulary field only an earlier frame holds still lists its entries", () => {
    const later = { version: "s2", sha256: "b", entities: [{ ...entity("arm", ""), fields: [field("size")] }] };
    const held = { version: "s1", sha256: "a", entities: [{ ...entity("arm", ""), fields: [field("colour", { vocabulary: "arm.colour" })] }] };
    const [arm] = schemaGroupsOf({ ...run, frames: [held, later] }, vocabularies);
    expect(arm?.vocabularies).toEqual(["arm.colour"]);
    expect(arm?.labels.map((l) => l.id)).toEqual(["c1"]);
  });
});

describe("reportedFormsOf", () => {
  const colours: Vocabulary[] = [
    {
      ...vocabularies[0],
      retired: [
        { oldId: "c0", reason: "duplicate", version: "v001", replacedBy: "c1", consider: [], targetField: "", migrationRule: "" },
        { oldId: "c9", reason: "erroneous", version: "v001", replacedBy: "", consider: [], targetField: "", migrationRule: "" },
      ],
    },
  ];
  const armOf = (paperId: string, ...values: Value[]) =>
    result(paperId, [{ entity: "arm", key: `a-${paperId}`, parentKey: "", cells: [cell("colour", ...values)] }]);
  const formsOf = (...rs: Result[]) => reportedFormsOf(rs, termsOf(colours)).get("arm.colour:c1");

  it("groups a label's Term values by printed form, most cells first, then by spelling", () => {
    expect(
      formsOf(
        armOf("p2", term("c1", "crimson"), term("c1", "red")),
        armOf("p1", term("c1", "red"), term("c1", "Crimson")),
        armOf("p3", term("c1", "red"))
      )
    ).toEqual([
      { printed: "red", cells: 3, paperIds: ["p1", "p2", "p3"] },
      { printed: "crimson", cells: 1, paperIds: ["p2"] },
      { printed: "Crimson", cells: 1, paperIds: ["p1"] },
    ]);
  });

  it("counts a list field's values one by one", () => {
    expect(formsOf(armOf("p1", term("c1", "red"), term("c1", "red")))).toEqual([
      { printed: "red", cells: 2, paperIds: ["p1"] },
    ]);
  });

  it("puts values with no printed label on one form with an empty printed, last", () => {
    expect(formsOf(armOf("p1", term("c1"), term("c1", "red")), armOf("p2", term("c1"), term("c1")))).toEqual([
      { printed: "red", cells: 1, paperIds: ["p1"] },
      { printed: "", cells: 3, paperIds: ["p1", "p2"] },
    ]);
  });

  it("folds a retired id onto its replacement, and lists one with none under no label", () => {
    const forms = reportedFormsOf([armOf("p1", term("c0", "scarlet"), term("c1", "red"), term("c9", "rose"))], termsOf(colours));
    expect(forms.get("arm.colour:c1")).toEqual([
      { printed: "red", cells: 1, paperIds: ["p1"] },
      { printed: "scarlet", cells: 1, paperIds: ["p1"] },
    ]);
    expect(forms.has("arm.colour:c9")).toBe(false);
    expect(forms.has("arm.colour:c0")).toBe(false);
  });

  it("follows a replacedBy chain to its end, and a cycle settles on no entry", () => {
    const retired = (oldId: string, replacedBy: string) => ({
      oldId,
      reason: "duplicate",
      version: "v001",
      replacedBy,
      consider: [],
      targetField: "",
      migrationRule: "",
    });
    const chained = [{ ...colours[0], retired: [retired("c0", "cx"), retired("cx", "c1"), retired("d0", "d1"), retired("d1", "d0")] }];
    const forms = reportedFormsOf([armOf("p1", term("c0", "scarlet"), term("cx", "rose"), term("d0", "a"))], termsOf(chained));
    expect(forms.get("arm.colour:c1")).toEqual([
      { printed: "rose", cells: 1, paperIds: ["p1"] },
      { printed: "scarlet", cells: 1, paperIds: ["p1"] },
    ]);
    expect(forms.has("arm.colour:d1")).toBe(false);
  });

  it("leaves out missing values, other kinds and a pending request, which has no id", () => {
    const forms = reportedFormsOf([armOf("p1", missing, text("red"), term("", "Blue"))], termsOf(colours));
    expect(forms.size).toBe(0);
  });

  it("is empty before any result is read, and with no vocabularies lists nothing", () => {
    expect(reportedFormsOf([], termsOf(colours)).size).toBe(0);
    expect(reportedFormsOf([armOf("p1", term("c0", "scarlet"))], termsOf([])).size).toBe(0);
  });
});

describe("openReads", () => {
  it("opens every settled read and the first RESULT_READS of the rest", () => {
    const settled = [true, false, true, ...Array<boolean>(RESULT_READS + 2).fill(false)];
    const open = openReads(settled);
    expect(open.filter((o, i) => o && !settled[i])).toHaveLength(RESULT_READS);
    expect(open.slice(0, RESULT_READS + 2).every(Boolean)).toBe(true);
    expect(open.at(-1)).toBe(false);
  });
});
