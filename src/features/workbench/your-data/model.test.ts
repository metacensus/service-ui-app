import { AnalysisFilter_Operator, AnalysisMeasure_Kind, UnsignedClient, Value_Kind, type AnalysisComparability, type AnalysisFilter, type AnalysisSelection, type Result, type Run, type Value } from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { createFake } from "../fake/fake";
import { draftFor, type SpecPatch } from "../spec/model";
import { SpecStore } from "../spec/store";
import { createSpec } from "../spec/write";
import { RUN, TOPIC } from "../fake/fixtures";
import { fakeFetch } from "../fake/serve";
import { CLAUSE_FIELDS, OTHER_FIELDS, yourDataFixture } from "./fixtures";
import { WEIGHT, partsData, partsSelection } from "./partsFixtures";
import {
  armKeeps,
  armText,
  changedBy,
  fieldMatches,
  fieldOf,
  fitOf,
  uncheckedFits,
  filterText,
  filtersOf,
  groupsOf,
  isSparse,
  keeps,
  keepsText,
  dataOf,
  mapLimit,
  panelChange,
  panelSelection,
  readingOf,
  selectionKeeps,
  valueKeeps,
  valuesShown,
  restOf,
  place,
  keepersFirst,
  checkCounts,
  readRunResults,
  statsOf,
  takenBy,
  topText,
  topValues,
  usedBy,
  type RunData,
  type Slot,
} from "./model";

const filter = (field: string, values: string[], operator = AnalysisFilter_Operator.In): AnalysisFilter => ({
  field,
  operator,
  values,
  acts: [],
});

const readWith = async (names = CLAUSE_FIELDS, spy?: (resultId: string) => void) => {
  const fixture = yourDataFixture(names);
  const fetch = fakeFetch(createFake({ fixture }));
  const unsigned = new UnsignedClient({ baseUrl: "", fetch });
  const { vocabularies, results } = await readRunResults(
    {
      listVocabularies: (req) => unsigned.listVocabularies(req),
      getResult: (req) => {
        spy?.(req.resultId);
        return unsigned.getResult(req);
      },
      listResults: (req) => unsigned.listResults(req),
    },
    TOPIC,
    RUN,
    "s001",
  );
  return dataOf(fixture.runs[0]!, "s001", vocabularies, results);
};
const read = () => readWith();

describe("the run's data", () => {
  it("reads the frame's fields and the rows of the schema version's results, and no other", async () => {
    const read = vi.fn();
    const data = await readWith(CLAUSE_FIELDS, read);
    expect(read).toHaveBeenCalledTimes(3);
    expect(data.rows).toHaveLength(8);
    expect(data.rows.every((row) => row.key && row.paperId !== "paper-0")).toBe(true);
  });

  it("reads the frame's fields through the run routes", async () => {
    const data = await read();
    expect(data.fields.map((f) => [f.name, f.required])).toEqual([
      ["outcome", true],
      ["exposure", true],
      ["comparator", true],
      ["setting", false],
      ["region", false],
    ]);
    expect(data.rows).toHaveLength(8);
  });

  it("counts each value's rows and papers, listing a vocabulary's unused entries", async () => {
    const data = await read();
    const { values, fill } = statsOf(data, fieldOf(data, "outcome")!);
    expect(fill).toBe(1);
    expect(values.map((v) => [v.label, v.rows, v.papers])).toEqual([
      ["toxicity", 4, 3],
      ["response", 4, 3],
      ["survival", 0, 0],
    ]);
  });

  it("lists a field's values, and a sparse field's fill", async () => {
    const data = await read();
    expect(statsOf(data, fieldOf(data, "setting")!).values.map((v) => [v.id, v.rows, v.papers])).toEqual([
      ["inpatient", 5, 2],
      ["outpatient", 3, 1],
    ]);
    const region = statsOf(data, fieldOf(data, "region")!);
    expect(region.fill).toBe(1 / 8);
    expect(isSparse(region.fill)).toBe(true);
    expect(isSparse(1)).toBe(false);
  });

  it("keeps the rows and papers every filter keeps", async () => {
    const data = await read();
    const clauses = [filter("outcome", ["toxicity"]), filter("exposure", ["variant"]), filter("comparator", ["wild type"])];
    expect(keeps(data, clauses)).toEqual({ rows: 4, ofRows: 8, ofPapers: 3, papers: ["paper-1", "paper-2", "paper-3"] });
    const inpatient = keeps(data, [...clauses, filter("setting", ["inpatient"])]);
    expect(keepsText(inpatient)).toBe("Keeps 3 of 8 rows · 2 of 3 papers");
    expect(keeps(data, [filter("outcome", ["toxicity"], AnalysisFilter_Operator.NotIn)]).rows).toBe(4);
    expect(keeps(data, [])).toEqual({ rows: 8, ofRows: 8, ofPapers: 3, papers: ["paper-1", "paper-2", "paper-3"] });
    expect(keeps(data, [...clauses, filter("setting", ["inpatient"])]).papers).toEqual(["paper-1", "paper-3"]);
  });

  it("counts a paper when its kept rows keep every arm the reading sets", () => {
    const row = (key: string, paperId: string, arm: string) => ({ entity: "arm", key, parentKey: "", paperId, cells: { arm: [arm] } });
    const data: RunData = {
      parents: { arm: "" },
      fields: [{ name: "arm", type: "string", entity: "arm", description: "", required: false, derived: false, vocabulary: "a" }],
      countFields: [],
      rows: [row("a1", "p1", "x"), row("a2", "p1", "y"), row("b1", "p2", "x"), row("c1", "p3", "y")],
      vocabularies: {},
      retired: {},
    };
    const both = { filters: [], arms: [filter("arm", ["x"]), filter("arm", ["y"])] };
    const counts = { events: "e", total: "t" };
    expect(keeps(data, both, true, counts)).toEqual({ rows: 4, ofRows: 4, papers: ["p1"], ofPapers: 3 });
    expect(keeps(data, { ...both, arms: [both.arms[0]!] }, true, counts)).toMatchObject({ rows: 2, papers: ["p1", "p2"] });
    expect(keeps(data, both, true, undefined)).toMatchObject({ rows: 4, papers: ["p1", "p2", "p3"] });
    const held = { runId: RUN, schemaVersion: "s001", measure: AnalysisMeasure_Kind.OddsRatio, tally: "", includeDerived: true, filters: [], exposure: both.arms[0], comparator: both.arms[1], counts };
    expect(checkCounts(data, held, undefined)).toMatchObject({ every: false, rowsKept: 4, papersKept: ["p1"] });
  });

  it("words a filter, labelled by its vocabulary", async () => {
    const data = await read();
    expect(filterText(data, filter("outcome", ["toxicity", "response"]))).toBe("toxicity, response");
    expect(filterText(data, filter("outcome", ["toxicity"], AnalysisFilter_Operator.NotIn))).toBe("not toxicity");
    expect(filterText(data, filter("outcome", ["toxicity"], AnalysisFilter_Operator.Unspecified))).toBe("not toxicity");
    expect(filterText(undefined, undefined)).toBe("Not set");
  });

  it("groups the fields the clauses leave, the required ones first", async () => {
    const data = await read();
    expect(groupsOf(data.fields, new Set()).map((g) => [g.title, g.fields.map((f) => f.name)])).toEqual([
      ["Usual fields", ["outcome", "exposure", "comparator"]],
      ["finding", ["setting", "region"]],
    ]);
    expect(groupsOf(data.fields, new Set(["outcome", "exposure", "comparator", "setting"])).map((g) => g.title)).toEqual(["finding"]);
  });

  it("orders a selection's clauses before its filters", () => {
    const selection = { runId: RUN, schemaVersion: "s001", measure: AnalysisMeasure_Kind.OddsRatio, tally: "", includeDerived: false, filters: [filter("setting", ["a"])], outcome: filter("outcome", ["x"]) };
    expect(filtersOf(selection).map((f) => f.field)).toEqual(["outcome", "setting"]);
  });

  it("counts a derived field's values only when the selection includes derived values", async () => {
    const data = await read();
    const derived: RunData = { ...data, fields: data.fields.map((f) => (f.name === "setting" ? { ...f, derived: true } : f)) };
    const field = fieldOf(derived, "setting")!;
    expect(statsOf(derived, field, false)).toMatchObject({ fill: 0 });
    expect(statsOf(derived, field, true).fill).toBe(1);
    expect(keeps(derived, [filter("setting", ["inpatient"])], false).rows).toBe(0);
    expect(keeps(derived, [filter("setting", ["inpatient"])], true).rows).toBe(5);
  });

  it("applies a filter on a parent entity to its child rows through the parent chain", () => {
    const row = (entity: string, key: string, parentKey: string, paperId: string, cells: Record<string, string[]>) => ({
      entity,
      key,
      parentKey,
      paperId,
      cells,
    });
    const data: RunData = {
      parents: { study: "", finding: "study" },
      fields: [
        { name: "region", type: "string", entity: "study", description: "", required: false, derived: false, vocabulary: "r" },
        { name: "outcome", type: "string", entity: "finding", description: "", required: false, derived: false, vocabulary: "o" },
      ],
      countFields: [],
      rows: [
        row("study", "s1", "", "p1", { region: ["EU"] }),
        row("finding", "f1", "s1", "p1", { outcome: ["tox"] }),
        row("finding", "f2", "s1", "p1", { outcome: ["resp"] }),
        row("study", "s2", "", "p2", { region: ["US"] }),
        row("finding", "f3", "s2", "p2", { outcome: ["tox"] }),
      ],
      vocabularies: {},
      retired: {},
    };
    expect(keeps(data, [filter("outcome", ["tox"])])).toEqual({ rows: 2, ofRows: 3, ofPapers: 2, papers: ["p1", "p2"] });
    expect(keeps(data, [filter("outcome", ["tox"], AnalysisFilter_Operator.Unspecified)]).rows).toBe(1);
    expect(keeps(data, [filter("outcome", ["tox"]), filter("region", ["EU"])])).toMatchObject({ rows: 1, ofRows: 3, papers: ["p1"], ofPapers: 2 });
    expect(keeps(data, [filter("region", ["EU"])])).toMatchObject({ rows: 1, ofRows: 2, papers: ["p1"], ofPapers: 2 });
  });

  it("reads at most a few results at once, keeping their order", async () => {
    let live = 0;
    let most = 0;
    const out = await mapLimit(Array.from({ length: 20 }, (_, i) => i), 6, async (i) => {
      most = Math.max(most, ++live);
      await new Promise((resolve) => setTimeout(resolve, 1));
      live--;
      return i * 2;
    });
    expect(most).toBe(6);
    expect(out).toEqual(Array.from({ length: 20 }, (_, i) => i * 2));
  });

  it("offers only fields with a vocabulary, and sets a new exploration's clauses by any field, each as a saved revision", async () => {
    const data = await readWith(OTHER_FIELDS);
    const groups = groupsOf(data.fields, new Set());
    expect(groups.flatMap((g) => g.fields.map((f) => f.name))).toContain("outcome_clean");
    expect(groupsOf([{ ...data.fields[0]!, vocabulary: "" }], new Set())).toEqual([]);

    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake({ fixture: yourDataFixture(OTHER_FIELDS) })) });
    const store = new SpecStore(api, TOPIC);
    store.read(await createSpec(api, TOPIC, draftFor(RUN, "s001")));
    const set = (patch: SpecPatch) => store.write(patch);
    expect((await set({ selection: { outcome: filter("outcome_clean", ["toxicity"]) } })).kind).toBe("saved");
    expect((await set({ selection: { exposure: filter("variant", ["variant"]) } })).kind).toBe("saved");
    expect((await set({ selection: { comparator: filter("arm", ["wild type"]) } })).kind).toBe("saved");
    expect((await set({ selection: { measure: AnalysisMeasure_Kind.OddsRatio } })).kind).toBe("saved");
    expect(store.base()?.revision).toBe(5);
  });
});

describe("the fit of a study to the question", () => {
  const row = (key: string, entity: string, parentKey: string, cells: Record<string, string[]>, printed?: Record<string, string[]>) => ({ paperId: key.split("/")[0]!, entity, key, parentKey, cells, printed });
  const field = (name: string, entity: string, over: Partial<RunData["fields"][number]> = {}) => ({ name, type: "string", entity, description: "", required: false, derived: false, vocabulary: name, printedField: "", ...over });
  const data: RunData = {
    parents: { finding: "", arm: "finding" },
    fields: [field("outcome", "finding"), field("group", "arm"), field("setting", "finding")],
    countFields: [],
    vocabularies: {},
    retired: {},
    rows: [
      row("a/f", "finding", "", { outcome: ["toxicity"], setting: ["inpatient"] }),
      row("a/f/x", "arm", "a/f", { group: ["variant"] }),
      row("a/f/c", "arm", "a/f", { group: ["wild"] }),
      row("b/f", "finding", "", { outcome: ["response"] }),
      row("b/f/x", "arm", "b/f", { group: ["variant"] }),
      row("b/f/c", "arm", "b/f", { group: ["wild"] }),
      row("c/f", "finding", "", {}),
      row("c/f/x", "arm", "c/f", { group: ["variant"] }),
    ],
  };
  const counts = { events: "e", total: "t" };
  const selection = (over: Partial<AnalysisSelection> = {}): AnalysisSelection => ({
    runId: "r",
    schemaVersion: "s",
    outcome: filter("outcome", ["toxicity"]),
    exposure: filter("group", ["variant"]),
    comparator: filter("group", ["wild"]),
    measure: AnalysisMeasure_Kind.OddsRatio,
    includeDerived: true,
    tally: "",
    filters: [],
    ...over,
  });
  const study = (paperId: string, rowId: string, exposedRowId = "", comparatorRowId = "") => ({ paperId, rowId, why: "", acts: [], exposedRowId, comparatorRowId });
  const comparability = (studies: ReturnType<typeof study>[], exclusions: string[] = [], dropped: string[] = []): AnalysisComparability => ({
    variants: [],
    overlaps: dropped.map((droppedPaperId) => ({ keptPaperId: "k", droppedPaperId, why: "", acts: [] })),
    studies,
    exclusions: exclusions.map((paperId) => ({ paperId, why: "", acts: [] })),
  });
  const one = (d: RunData, sel: AnalysisSelection, key: string, rowId: string, exposed = "", comparator = "") => fitOf(d, sel, comparability([study(key, rowId, exposed, comparator)])).get(key)!;
  const noArms = { comparator: undefined, exposure: undefined };

  it("reads each clause from the row or its parents, and separates a contradiction from a missing value", () => {
    const fits = fitOf(data, selection({ counts }), comparability([study("a", "", "a/f/x", "a/f/c"), study("b", "", "b/f/x", "b/f/c"), study("c", "", "c/f/x", "a/f/c")]));
    expect(fits.get("a")).toEqual({ fails: [], unsaid: [], unread: [], unchecked: undefined });
    expect(fits.get("b")!.fails).toEqual(["Outcome is response, and the question keeps toxicity."]);
    expect(fits.get("c")!.fails).toEqual([]);
    expect(fits.get("c")!.unsaid).toEqual([{ text: "The exposed group: Outcome has no value.", field: "outcome", under: [] }]);
  });

  it("checks the exposed group against the exposure and the comparator group against the comparator", () => {
    expect(one(data, selection({ counts }), "a", "", "a/f/c", "a/f/x").fails).toEqual([
      "The exposed group: Exposure (group) is wild, and the question keeps variant.",
      "The comparator group: Comparator (group) is variant, and the question keeps wild.",
    ]);
  });

  it("holds the outcome and each filter to both rows of a study under counts, each on its own", () => {
    const apart = { ...data, rows: data.rows.map((r) => (r.key === "a/f/c" ? { ...r, entity: "finding", parentKey: "", cells: { outcome: ["response"], setting: ["outpatient"], group: ["wild"] } } : r)) };
    const fits = one(apart, selection({ counts, filters: [filter("setting", ["inpatient"])] }), "a", "", "a/f/x", "a/f/c");
    expect(fits.fails).toEqual([
      "The comparator group: Outcome is response, and the question keeps toxicity.",
      "The comparator group: setting is outpatient, and the question keeps inpatient.",
    ]);
  });

  it("without counts holds the one row to the outcome, both arms and every filter", () => {
    const fits = one(data, selection({ exposure: filter("group", ["variant"]), comparator: undefined, filters: [filter("setting", ["outpatient"])] }), "a", "a/f/x");
    expect(fits.fails).toEqual(["setting is inpatient, and the question keeps outpatient."]);
    const b = one(data, selection({ comparator: undefined, filters: [filter("setting", ["outpatient"])] }), "b", "b/f/x");
    expect(b.fails).toHaveLength(1);
    expect(b.unsaid.map((u) => u.text)).toEqual(["setting has no value."]);
  });

  it("without counts holds the one row to the comparator as well", () => {
    expect(one(data, selection({ exposure: undefined }), "a", "a/f/x").fails).toEqual(["Comparator (group) is variant, and the question keeps wild."]);
    expect(one(data, selection({ exposure: undefined }), "a", "a/f/c").fails).toEqual([]);
  });

  it("keeps a row whose cell holds several values when any of them is one the clause keeps", () => {
    const many = { ...data, rows: data.rows.map((r) => (r.key === "a/f" ? { ...r, cells: { ...r.cells, outcome: ["response", "toxicity"] } } : r)) };
    expect(one(many, selection(noArms), "a", "a/f/x").fails).toEqual([]);
    expect(one(many, selection({ ...noArms, outcome: filter("outcome", ["survival"]) }), "a", "a/f/x").fails).toEqual(["Outcome is response, toxicity, and the question keeps survival."]);
    expect(one(many, selection({ ...noArms, outcome: filter("outcome", ["toxicity"], AnalysisFilter_Operator.NotIn) }), "a", "a/f/x").fails).toHaveLength(1);
  });

  it("drops a value a NotIn filter names, and leaves out a study left out, dropped by an overlap, or whose row is not read", () => {
    const sel = selection({ comparator: undefined, outcome: filter("outcome", ["toxicity"], AnalysisFilter_Operator.NotIn) });
    const fits = fitOf(data, sel, comparability([study("a", "a/f/x"), study("b", "b/f/x"), study("z", "z/f/x")], ["b"]));
    expect(fits.get("a")!.fails).toEqual(["Outcome is toxicity, and the question drops toxicity."]);
    expect(fits.has("b")).toBe(false);
    expect(fitOf(data, selection(), comparability([study("a", "a/f/x")], [], ["a"])).has("a")).toBe(false);
  });

  it("drops a value an unset operator names, as the API does", () => {
    const sel = selection({ comparator: undefined, outcome: filter("outcome", ["toxicity"], AnalysisFilter_Operator.Unspecified) });
    const fits = fitOf(data, sel, comparability([study("a", "a/f/x")]));
    expect(fits.get("a")!.fails).toEqual(["Outcome is toxicity, and the question drops toxicity."]);
  });

  it("says a study was not checked when its rows are not in the run, or only one of its two groups", () => {
    expect(fitOf(data, selection({ counts }), comparability([study("z", "", "z/f/x", "z/f/c")])).get("z")).toMatchObject({ fails: [], unchecked: "Its rows are not in the run." });
    expect(fitOf(data, selection(noArms), comparability([study("z", "z/f/x")])).get("z")!.unchecked).toBe("Its rows are not in the run.");
    const half = fitOf(data, selection({ counts }), comparability([study("a", "", "a/f/x", "z/f/c")])).get("a")!;
    expect(half.unchecked).toBe("Its comparator group is not in the run, so only the other was checked.");
  });

  it("reads a field from the first row up whose entity has it, taking a name two levels share from the lower", () => {
    const shared = { ...data, fields: [...data.fields, field("outcome", "arm")], rows: [...data.rows, row("d/f", "finding", "", { outcome: ["response"] }), row("d/f/x", "arm", "d/f", { outcome: ["toxicity"], group: ["variant"] })] };
    expect(one(shared, selection(noArms), "d", "d/f/x")).toMatchObject({ fails: [], unsaid: [] });
    expect(one(shared, selection(noArms), "d", "d/f")).toMatchObject({ fails: ["Outcome is response, and the question keeps toxicity."] });
  });

  it("reads past a row that holds no value to the nearest that does, as the worker does", () => {
    const empty = { ...data, fields: [...data.fields, field("outcome", "arm")], rows: [...data.rows, row("e/f", "finding", "", { outcome: ["response"] }), row("e/f/x", "arm", "e/f", { group: ["variant"] })] };
    expect(one(empty, selection(noArms), "e", "e/f/x")).toMatchObject({ fails: ["Outcome is response, and the question keeps toxicity."], unsaid: [] });
    expect(one(empty, selection(noArms), "a", "a/f/x").fails).toEqual([]);
  });

  it("reads a value from an ancestor however far up, where the entities between do not have the field", () => {
    const deep = { ...data, parents: { finding: "", arm: "finding", detail: "arm" }, rows: [...data.rows, row("a/f/x/d", "detail", "a/f/x", {})] };
    expect(one(deep, selection(noArms), "a", "a/f/x/d")).toMatchObject({ fails: [], unsaid: [], unread: [] });
    expect(one(deep, selection({ ...noArms, outcome: filter("outcome", ["response"]) }), "a", "a/f/x/d").fails).toHaveLength(1);
  });

  it("reads a pending term, an empty cell and a Missing value as no value, and shows what a pending term printed", () => {
    const value = (kind: Value_Kind, over: object = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...over }) as unknown as Value;
    const resultOf = (key: string, values: Value[] | undefined) =>
      ({ paperId: key, schemaVersion: "s", rows: [{ entity: "finding", key, parentKey: "", cells: values ? [{ field: "outcome", values, evidenceKeys: [] }] : [] }] }) as unknown as Result;
    const run = { frames: [{ version: "s", entities: [{ name: "finding", parent: "", fields: [{ name: "outcome", type: "string", mode: "stated", required: false, vocabulary: "v", printedField: "" }] }] }] } as unknown as Run;
    const read = dataOf(run, "s", [], [
      resultOf("pending", [value(Value_Kind.Term, { term: { vocabulary: "v", id: "", printed: "rash, grade 2" } })]),
      resultOf("empty", []),
      resultOf("missing", [value(Value_Kind.Missing, { missing: "not_reported" })]),
      resultOf("coded", [value(Value_Kind.Term, { term: { vocabulary: "v", id: "response", printed: "response" } })]),
    ]);
    const fits = fitOf(read, selection(noArms), comparability(["pending", "empty", "missing", "coded"].map((key) => study(key, key))));
    const said = (key: string) => fits.get(key)!.unsaid.map((u) => u.text);
    expect(fits.get("pending")!.fails).toEqual([]);
    expect(said("pending")).toEqual(['Outcome has no value. Its code is pending: the paper printed "rash, grade 2".']);
    expect(said("empty")).toEqual(["Outcome has no value."]);
    expect(said("missing")).toEqual(["Outcome has no value."]);
    expect(fits.get("coded")!.fails).toHaveLength(1);
  });

  it("names the other fields of the same printed label that hold a value, and says only that the same words are coded there", () => {
    const alt = {
      ...data,
      fields: [
        ...data.fields.map((f) => (f.name === "outcome" ? { ...f, printedField: "label" } : f)),
        field("outcome_alt", "finding", { printedField: "label" }),
        field("outcome_more", "finding", { printedField: "label" }),
        field("elsewhere", "finding", { printedField: "other" }),
        field("outcome_lower", "arm", { printedField: "label" }),
      ],
      rows: data.rows.map((r) => (r.key === "c/f" ? { ...r, cells: { outcome_alt: ["response"], outcome_more: ["toxicity"], elsewhere: ["x"] } } : r)),
    };
    const unsaid = one(alt, selection(noArms), "c", "c/f/x").unsaid;
    expect(unsaid).toEqual([{ text: "Outcome has no value. The same printed words are coded under outcome alt, outcome more.", field: "outcome", under: ["outcome alt", "outcome more"] }]);
    const unlinked = { ...alt, fields: alt.fields.map((f) => (f.name === "outcome_alt" || f.name === "outcome_more" ? { ...f, printedField: "other" } : f)) };
    expect(one(unlinked, selection(noArms), "c", "c/f/x").unsaid[0]!.under).toEqual([]);
  });

  it("says a pending code first, then the other fields, and reads printed words only from the field's own entity", () => {
    const base = {
      ...data,
      fields: [...data.fields.map((f) => (f.name === "outcome" ? { ...f, printedField: "label" } : f)), field("outcome_alt", "finding", { printedField: "label" }), field("label", "finding", { vocabulary: "" }), field("label", "arm", { vocabulary: "" })],
    };
    const both = { ...base, rows: base.rows.map((r) => (r.key === "c/f" ? { ...r, cells: { outcome_alt: ["response"] }, printed: { outcome: ["mild rash"], label: ["finding words"] } } : r.key === "c/f/x" ? { ...r, printed: { label: ["arm words"] } } : r)) };
    expect(one(both, selection(noArms), "c", "c/f/x").unsaid[0]!.text).toBe('Outcome has no value. Its code is pending: the paper printed "mild rash". The same printed words are coded under outcome alt.');
    const words = { ...both, fields: both.fields.filter((f) => f.name !== "outcome_alt"), rows: both.rows.map((r) => (r.key === "c/f" ? { ...r, cells: {}, printed: { label: ["finding words"] } } : r)) };
    expect(one(words, selection(noArms), "c", "c/f/x").unsaid[0]!.text).toBe('Outcome has no value. The paper printed "finding words".');
  });

  it("reads a derived value only when the selection keeps derived values, and says why it cannot be read otherwise", () => {
    const derived = { ...data, fields: data.fields.map((f) => (f.name === "outcome" ? { ...f, derived: true } : f)) };
    const off = one(derived, selection({ ...noArms, includeDerived: false }), "a", "a/f/x");
    expect(off.unsaid).toEqual([]);
    expect(off.unread).toEqual(["Outcome is derived from the paper rather than reported in it, and Values is set to Reported, so the app can't check it."]);
    expect(one(derived, selection({ ...noArms, includeDerived: true }), "a", "a/f/x")).toMatchObject({ fails: [], unsaid: [], unread: [] });
    const against = one(derived, selection({ ...noArms, outcome: filter("outcome", ["response"]), includeDerived: false }), "a", "a/f/x");
    expect(against.unread).toEqual([]);
    expect(against.fails).toEqual(["Outcome is toxicity, a value the run derived, and the question keeps response."]);
  });

  it("says a field the row does not reach, or the schema lacks, cannot be read, and is not no value", () => {
    const reach = one(data, selection({ ...noArms, filters: [filter("group", ["variant"])] }), "b", "b/f");
    expect(reach.unread).toEqual(["This study has no group field, so the app can't check it."]);
    expect(reach.unsaid).toEqual([]);
    const lacks = one(data, selection({ ...noArms, filters: [filter("nowhere", ["x"])] }), "a", "a/f/x");
    expect(lacks.unread).toEqual(["The schema has no nowhere field, so the app can't check it."]);
  });

  it("says a field with no vocabulary that holds a value has no codes to compare, and is not no value", () => {
    const plain = { ...data, fields: data.fields.map((f) => (f.name === "setting" ? { ...f, vocabulary: "" } : f)), rows: data.rows.map((r) => (r.key === "a/f" ? { ...r, cells: { outcome: ["toxicity"] }, printed: { setting: ["ward 3"] } } : r)) };
    const fits = one(plain, selection({ ...noArms, filters: [filter("setting", ["inpatient"])] }), "a", "a/f/x");
    expect(fits.unread).toEqual(["Setting has no fixed list of values, so the app can't check it."]);
    expect(fits.unsaid).toEqual([]);
    expect(one(plain, selection({ ...noArms, filters: [filter("setting", ["inpatient"])] }), "b", "b/f/x").unsaid).toHaveLength(1);
  });

  it("holds a fit that says every study was not checked, apart from those left out or dropped", () => {
    const held = comparability([study("a", "a/f/x"), study("b", "b/f/x"), study("c", "c/f/x")], ["b"], ["c"]);
    expect([...uncheckedFits(held, "loading")]).toEqual([["a", { fails: [], unsaid: [], unread: [], unchecked: "loading" }]]);
  });
});


describe("the filter panel's model", () => {
  const selection = (counts?: { events: string; total: string }, exposure = filter("exposure", ["variant"]), comparator = filter("exposure", ["other"])): AnalysisSelection => ({
    runId: RUN,
    schemaVersion: "s001",
    measure: AnalysisMeasure_Kind.OddsRatio,
    includeDerived: false,
    tally: "",
    filters: [filter("setting", ["inpatient"])],
    outcome: filter("outcome", ["toxicity"]),
    exposure,
    comparator,
    counts,
  });
  const counts = { events: "events", total: "total" };
  const exposureSlot: Slot = { kind: "clause", clause: "exposure" };
  const comparatorSlot: Slot = { kind: "clause", clause: "comparator" };

  it("lists a field's top values, the ones matching the search first, and leaves out those no row holds", async () => {
    const data = await read();
    const outcome = statsOf(data, fieldOf(data, "outcome")!);
    expect(topValues(outcome, "").top.map((v) => v.id)).toEqual(["toxicity", "response"]);
    expect(topValues(outcome, "").more).toBe(0);
    expect(topValues(outcome, "resp").top.map((v) => v.id)).toEqual(["response", "toxicity"]);
    const one = topValues(outcome, "", 1);
    expect(one.top.map((v) => v.id)).toEqual(["toxicity"]);
    expect(one.more).toBe(1);
    expect(topText(one)).toBe("toxicity 4 · +1 more");
    expect(topText({ top: [], more: 0 })).toBe("No rows hold a value");
  });

  it("matches a field by its name, reader name, description or a value's label", async () => {
    const data = await read();
    const named: RunData = { ...data, fields: data.fields.map((f) => (f.name === "setting" ? { ...f, name: "care_setting" } : f)) };
    const field = fieldOf(named, "care_setting")!;
    const stats = statsOf(named, field);
    for (const needle of ["care_set", "care set", "treated", "outpat", ""]) expect(fieldMatches(field, stats, needle)).toBe(true);
    expect(fieldMatches(field, stats, "toxicity")).toBe(false);
  });

  it("frees the slot's own field, and the other arm's only under counts", () => {
    const plain = selection();
    expect([...takenBy(plain, exposureSlot)].sort()).toEqual(["exposure", "outcome", "setting"]);
    expect([...takenBy(plain, { kind: "filter", field: "setting" })].sort()).toEqual(["exposure", "outcome"]);
    expect([...takenBy(plain, { kind: "add" })].sort()).toEqual(["exposure", "outcome", "setting"]);
    expect([...takenBy(selection(counts), exposureSlot)].sort()).toEqual(["outcome", "setting"]);
    expect([...takenBy(selection(undefined, filter("exposure", ["variant"]), filter("other", ["x"])), exposureSlot)].sort()).toEqual(["other", "outcome", "setting"]);
  });

  it("names the other arm and its values on a shared field under counts, and nothing else", () => {
    expect(usedBy(selection(counts), exposureSlot, "exposure")).toEqual({ arm: "Comparator", values: ["other"] });
    expect(usedBy(selection(counts), comparatorSlot, "exposure")).toEqual({ arm: "Exposure", values: ["variant"] });
    expect(usedBy(selection(), exposureSlot, "exposure")).toBeUndefined();
    expect(usedBy(selection(counts), exposureSlot, "setting")).toBeUndefined();
    expect(usedBy(selection(counts), { kind: "clause", clause: "outcome" }, "exposure")).toBeUndefined();
  });

  it("reads the selection a panel's close would leave, and the selection itself when it writes nothing", async () => {
    const data = await read();
    const outcomeSlot: Slot = { kind: "clause", clause: "outcome" };
    const at = (s: AnalysisSelection, slot: Slot, opened: AnalysisFilter | undefined, w?: AnalysisFilter) => panelSelection(s, slot, opened, w);
    const base = selection();
    expect(at(base, outcomeSlot, base.outcome, base.outcome)).toBe(base);
    expect(at(base, outcomeSlot, base.outcome, filter("outcome", []))).toBe(base);
    expect(at(base, outcomeSlot, base.outcome, filter("outcome", ["toxicity", "response"]))?.outcome?.values).toEqual(["toxicity", "response"]);
    expect(at(base, { kind: "filter", field: "setting" }, base.filters[0], filter("setting", ["outpatient"]))?.filters.map((f) => f.values)).toEqual([["outpatient"]]);
    expect(at(base, { kind: "add" }, undefined, filter("region", ["EU"]))?.filters.map((f) => f.field)).toEqual(["setting", "region"]);
    expect(at(base, { kind: "add" }, undefined, filter("region", []))).toBe(base);
    // A saved slot a previewed proposal moved to another field is left as it stands.
    expect(at(base, outcomeSlot, filter("region", ["EU"]), filter("region", ["US"]))).toBe(base);
    const both = filter("outcome", ["toxicity", "response"]);
    expect(selectionKeeps(data, at(base, outcomeSlot, base.outcome, both))).toEqual(selectionKeeps(data, { ...base, outcome: both }));
    // Under counts an arm counts with the other arm and the whole selection, not alone.
    const under = selection(counts);
    expect(selectionKeeps(data, at(under, exposureSlot, under.exposure, filter("exposure", ["variant", "other"])))).toEqual(keeps(data, readingOf(data, under), false, counts));
  });

  it("reads a selection through the one count the Studies line and the panel share", async () => {
    const data = await read();
    for (const counts of [undefined, { events: "events", total: "total" }])
      for (const includeDerived of [false, true]) {
        const s = { ...selection(counts), includeDerived };
        const kept = selectionKeeps(data, s);
        expect(kept).toEqual(keeps(data, readingOf(data, s), includeDerived, counts));
        expect(checkCounts(data, s, undefined)).toMatchObject({ rowsKept: kept.rows, papersKept: kept.papers });
      }
    expect(selectionKeeps(data, undefined)).toEqual(keeps(data, [], false));
  });

  it("shows the values the run holds, the ones picked and the ones a search matches, those keeping rows first, and how many it leaves out", async () => {
    const data = await read();
    const values = valueKeeps(data, undefined, { kind: "add" }, fieldOf(data, "outcome")!);
    expect(values.map((v) => [v.id, v.rows, v.held])).toEqual([["toxicity", 4, true], ["response", 4, true], ["survival", 0, false]]);
    expect(valuesShown(values, [], "").shown.map((v) => v.id)).toEqual(["toxicity", "response"]);
    expect(valuesShown(values, [], "")).toMatchObject({ hidden: 1 });
    expect(valuesShown(values, ["survival"], "")).toMatchObject({ hidden: 0 });
    expect(valuesShown(values, [], "surv")).toMatchObject({ hidden: 0 });
    expect(valuesShown(values, [], "resp")).toMatchObject({ hidden: 1 });
  });

  it("lists the values that keep none after every value that keeps some, in vocabulary order", () => {
    const value = (id: string, rows: number) => ({ id, label: id, rows, papers: rows, held: true });
    expect(keepersFirst([value("a", 0), value("b", 2), value("c", 0), value("d", 1)]).map((v) => v.id)).toEqual(["b", "d", "a", "c"]);
  });

  describe("the filter a panel writes", () => {
    const act = { act: "Produced" } as unknown as AnalysisFilter["acts"][number];
    const saved = { ...filter("setting", ["inpatient", "outpatient"]), acts: [act] };
    const opened = filter("setting", ["inpatient"]);

    it("adds the values ticked and removes those unticked, keeping the saved filter's other fields", () => {
      expect(panelChange(saved, opened, filter("setting", ["outpatient"]))).toEqual({ ...saved, values: ["outpatient"] });
      expect(panelChange({ ...saved, values: ["inpatient"] }, opened, filter("setting", ["inpatient", "outpatient"]))).toEqual({ ...saved, values: ["inpatient", "outpatient"] });
    });

    it("replaces the operator only when the member flipped it", () => {
      const flipped = panelChange(saved, opened, filter("setting", ["inpatient"], AnalysisFilter_Operator.NotIn));
      expect(flipped).toEqual({ ...saved, operator: AnalysisFilter_Operator.NotIn });
      const other = { ...saved, operator: AnalysisFilter_Operator.NotIn };
      expect(panelChange(other, opened, filter("setting", ["inpatient", "outpatient"]))).toBeUndefined();
    });

    it("gives a new filter, with no acts, for a field the member chose or a slot that was empty", () => {
      expect(panelChange(saved, opened, { ...filter("region", ["EU"]), acts: [act] })).toEqual(filter("region", ["EU"]));
      expect(panelChange(undefined, undefined, filter("region", ["EU"]))).toEqual(filter("region", ["EU"]));
    });

    it("writes nothing when the saved slot holds another field, when no value is left, or when nothing changed", () => {
      expect(panelChange(filter("region", ["EU"]), opened, filter("setting", ["inpatient", "outpatient"]))).toBeUndefined();
      expect(panelChange(undefined, opened, filter("setting", ["inpatient", "outpatient"]))).toBeUndefined();
      expect(panelChange(saved, opened, filter("setting", []))).toBeUndefined();
      expect(panelChange(saved, opened, filter("region", []))).toBeUndefined();
      expect(panelChange(saved, opened, filter("setting", ["inpatient"]))).toBeUndefined();
    });

    it("writes nothing for an empty slot that was filled since, or a field another clause or filter now uses", () => {
      expect(panelChange(filter("region", ["US"]), undefined, filter("region", ["EU"]))).toBeUndefined();
      expect(panelChange(undefined, undefined, filter("region", ["EU"]), new Set(["region"]))).toBeUndefined();
      expect(panelChange(saved, opened, filter("region", ["EU"]), new Set(["region"]))).toBeUndefined();
      expect(panelChange(undefined, undefined, filter("region", ["EU"]), new Set(["setting"]))).toEqual(filter("region", ["EU"]));
    });

    it("removes a refused value the member dropped", () => {
      const held = filter("setting", ["ward", "outpatient"]);
      expect(panelChange(held, held, filter("setting", ["inpatient"]))).toEqual({ ...held, values: ["inpatient"] });
    });

    it("tells a changed working filter from the one the panel opened on", () => {
      expect(changedBy(opened, filter("setting", ["inpatient"]))).toBe(false);
      expect(changedBy(opened, filter("setting", ["outpatient"]))).toBe(true);
      expect(changedBy(opened, filter("setting", ["inpatient"], AnalysisFilter_Operator.NotIn))).toBe(true);
      expect(changedBy(undefined, undefined)).toBe(false);
    });
  });
});

describe("what one arm keeps", () => {
  const data = partsData();
  const counted = { ...partsSelection(), counts: { events: "events", total: "total" } };

  it("is what the selection keeps when the other arm is unset", () => {
    const alone = { ...partsSelection(), comparator: undefined };
    expect(armKeeps(data, alone, "exposure")).toEqual(selectionKeeps(data, alone));
    expect(armKeeps(data, alone, "exposure").rows).toBe(2);
  });

  it("sets the other arm aside, so each arm reads its own rows under counts, rows and papers alike", () => {
    const exposure = armKeeps(data, counted, "exposure");
    const comparator = armKeeps(data, counted, "comparator");
    expect([exposure.rows, exposure.papers]).toEqual([2, ["paper-1", "paper-3"]]);
    expect([comparator.rows, comparator.papers.length]).toEqual([3, 3]);
  });

  it("applies the outcome and every filter", () => {
    expect(armKeeps(data, { ...counted, filters: [] }, "comparator").rows).toBe(4);
    expect(armKeeps(data, { ...counted, outcome: { ...counted.outcome!, values: ["unripe"] } }, "comparator").rows).toBe(0);
  });

  it("says the rows and the papers", () => {
    expect(armText(armKeeps(data, counted, "exposure"))).toBe("2 rows · 2 papers");
    expect(armText({ rows: 1, ofRows: 4, papers: ["a"], ofPapers: 2 })).toBe("1 row · 1 paper");
  });
});

describe("the total a selection's tally keeps", () => {
  const data = partsData(true);
  const weigh = (over: Partial<AnalysisSelection> = {}) => ({ ...partsSelection(), tally: WEIGHT, ...over });
  const sumOf = (keys: string[]) => keys.reduce((sum, key) => sum + (data.rows.find((row) => row.key === key)?.numbers?.[WEIGHT]?.[0] ?? 0), 0);

  it("sums the field over the kept rows alone", () => {
    const loose = selectionKeeps(data, weigh());
    const red = selectionKeeps(data, weigh({ filters: [filter("colour", ["red"])] }));
    expect([loose.rows, loose.total]).toEqual([2, sumOf(["row-1", "row-7"])]);
    expect([red.rows, red.total]).toEqual([1, sumOf(["row-1"])]);
  });

  it("adds nothing for a row with no value", () => {
    const all = keeps(data, [], true, undefined, WEIGHT);
    expect(all.rows).toBe(12);
    expect(all.total).toBe(1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11);
  });

  it("adds a row's own number only, so a parent's is not counted once for each child", () => {
    const rows = [
      { paperId: "p", entity: "study", key: "a", parentKey: "", cells: {}, numbers: { [WEIGHT]: [5] } },
      { paperId: "p", entity: "arm", key: "b", parentKey: "a", cells: {} },
      { paperId: "p", entity: "arm", key: "c", parentKey: "a", cells: {} },
    ];
    const nested = { ...data, parents: { study: "", arm: "study" }, rows };
    expect(keeps(nested, [], true, undefined, WEIGHT)).toMatchObject({ rows: 3, total: 5 });
    expect(keeps({ ...nested, rows: rows.slice(1) }, [], true, undefined, WEIGHT).total).toBe(0);
  });

  it("leaves the total absent when no field is chosen", () => {
    expect("total" in keeps(data, [], true)).toBe(false);
    expect("total" in selectionKeeps(data, partsSelection())).toBe(false);
  });

  it("carries the total through each arm and each value, without moving a row", () => {
    const withTotal = weigh();
    const exposure = armKeeps(data, withTotal, "exposure");
    expect(exposure.total).toBeGreaterThan(0);
    expect(exposure.rows).toBe(armKeeps(data, partsSelection(), "exposure").rows);
    const slot = { kind: "filter", field: "colour" } as const;
    const values = valueKeeps(data, withTotal, slot, data.fields.find((f) => f.name === "colour")!);
    const plain = valueKeeps(data, partsSelection(), slot, data.fields.find((f) => f.name === "colour")!);
    expect(values.map(({ id, rows, papers }) => [id, rows, papers])).toEqual(plain.map(({ id, rows, papers }) => [id, rows, papers]));
    expect(values.some((value) => value.total !== undefined && value.total > 0)).toBe(true);
    expect(plain.every((value) => value.total === undefined)).toBe(true);
  });

  it("says the total in a line only when it is there", () => {
    expect(armText({ rows: 1, ofRows: 4, papers: ["a"], ofPapers: 2, total: 7 }, "weight kg")).toBe("1 row · 1 paper · 7 weight kg");
    expect(armText({ rows: 1, ofRows: 4, papers: ["a"], ofPapers: 2 }, "weight kg")).toBe("1 row · 1 paper");
    expect(keepsText({ rows: 1, ofRows: 4, papers: ["a"], ofPapers: 2, total: 7 }, "weight kg")).toBe("Keeps 1 of 4 rows · 1 of 2 papers · 7 weight kg");
  });
});

describe("the counts a value keeps under the rest of the selection", () => {
  const base = (over: Partial<AnalysisSelection> = {}): AnalysisSelection => ({
    runId: RUN,
    schemaVersion: "s001",
    measure: AnalysisMeasure_Kind.OddsRatio,
    includeDerived: false,
    filters: [],
    outcome: filter("outcome", ["toxicity"]),
    exposure: filter("exposure", ["variant"]),
    comparator: filter("comparator", ["wild type"]),
    tally: "",
    ...over,
  });
  const ofValue = (rows: ReturnType<typeof valueKeeps>, id: string) => rows.find((row) => row.id === id)!;

  it("reads 0 rows and 0 papers for a value the run holds but the rest of the selection leaves none of", async () => {
    const data = await read();
    const selection = base({ filters: [filter("region", ["EU"])] });
    const setting = fieldOf(data, "setting")!;
    expect(ofValue(statsOf(data, setting).values.map((v) => ({ ...v, held: true })), "outpatient")).toMatchObject({ rows: 3, papers: 1 });
    const kept = valueKeeps(data, selection, { kind: "add" }, setting);
    expect(ofValue(kept, "outpatient")).toMatchObject({ rows: 0, papers: 0, held: true });
    expect(ofValue(kept, "inpatient")).toMatchObject({ rows: 1, papers: 1, held: true });
  });

  it("leaves the slot's own filter out", async () => {
    const data = await read();
    const selection = base({ filters: [filter("setting", ["inpatient"])] });
    const setting = fieldOf(data, "setting")!;
    expect(restOf(selection, { kind: "filter", field: "setting" })!.filters).toEqual([]);
    const kept = valueKeeps(data, selection, { kind: "filter", field: "setting" }, setting);
    expect(ofValue(kept, "outpatient").rows).toBe(1);
    expect(ofValue(valueKeeps(data, selection, { kind: "add" }, setting), "outpatient").rows).toBe(0);
  });

  it("counts a derived field's values only when the selection reads derived values", async () => {
    const data = await read();
    const derived = { ...data, fields: data.fields.map((field) => (field.name === "setting" ? { ...field, derived: true } : field)) };
    const setting = fieldOf(derived, "setting")!;
    expect(valueKeeps(derived, base(), { kind: "add" }, setting).map((v) => [v.rows, v.held])).toEqual([[0, false], [0, false]]);
    expect(ofValue(valueKeeps(derived, base({ includeDerived: true }), { kind: "add" }, setting), "inpatient")).toMatchObject({ rows: 3, held: true });
  });

  it("sets an arm's pair aside under counts, and keeps it without", async () => {
    const data = await read();
    const exposure = fieldOf(data, "exposure")!;
    const slot: Slot = { kind: "clause", clause: "exposure" };
    const counted = base({ counts: { events: "events", total: "total" }, outcome: filter("outcome", ["response"]), comparator: filter("exposure", ["other"]) });
    expect(restOf(counted, slot)).toMatchObject({ exposure: undefined, comparator: undefined });
    expect(restOf({ ...counted, counts: undefined }, slot)).toMatchObject({ exposure: undefined, comparator: counted.comparator });
    expect(ofValue(valueKeeps(data, counted, slot, exposure), "variant").rows).toBe(3);
  });

  it("leaves both arms when the slot is the outcome, under counts too", async () => {
    const data = await read();
    const counted = base({ counts: { events: "events", total: "total" }, exposure: filter("exposure", ["variant"]), comparator: filter("exposure", ["other"]) });
    const slot: Slot = { kind: "clause", clause: "outcome" };
    expect(restOf(counted, slot)).toMatchObject({ outcome: undefined, exposure: counted.exposure, comparator: counted.comparator });
    const outcome = fieldOf(data, "outcome")!;
    const kept = valueKeeps(data, counted, slot, outcome);
    for (const value of kept) {
      const total = selectionKeeps(data, place(counted, slot, filter("outcome", [value.id])));
      expect([value.rows, value.papers]).toEqual([total.rows, total.papers.length]);
    }
    expect(ofValue(kept, "toxicity").rows).toBe(4);
  });

  it("counts a single value as the selection with it placed counts, so the values and the total agree", async () => {
    const data = await read();
    const selection = base({ filters: [filter("setting", ["inpatient"])] });
    const slot: Slot = { kind: "clause", clause: "outcome" };
    const outcome = fieldOf(data, "outcome")!;
    for (const value of valueKeeps(data, selection, slot, outcome)) {
      const total = selectionKeeps(data, place(selection, slot, filter("outcome", [value.id])));
      expect([value.rows, value.papers]).toEqual([total.rows, total.papers.length]);
    }
  });
});
