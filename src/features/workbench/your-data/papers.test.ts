import { AnalysisFilter_Operator, PaperFilter_Paper_Outcome, type AnalysisFilter, type AnalysisSelection, type PaperFilter_Paper } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { describe, expect, it } from "vitest";
import { derivedChange, dataOf, panelSelection, selectionKeeps, VALUES, type Field, type RunData, type Row } from "./model";
import { SPEC, derivedCountsFixture } from "./derivedFixtures";
import { paperList, previewFilters, reasonOf } from "./papers";
import { partsData, partsSelection } from "./partsFixtures";

const keeps = (field: string, values: string[]): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });
const outcome = (paperId: string, kind: PaperFilter_Paper_Outcome, droppedBy: string[] = []): PaperFilter_Paper => ({ paperId, outcome: kind, rowIds: [], droppedBy });
const fields = (filters: AnalysisFilter[] | undefined) => filters?.map((filter) => filter.field);

describe("what the preview sends", () => {
  const data = partsData();

  it("is the outcome, the arms and every filter, without Counts", () => {
    expect(fields(previewFilters(data, partsSelection()))).toEqual(["result", "arm", "group", "colour"]);
  });

  it("is the outcome and every filter only, under Counts, since the arms may share a field", () => {
    const counts = { ...partsSelection(), counts: { events: "events", total: "total" } };
    expect(fields(previewFilters(data, counts))).toEqual(["result", "colour"]);
  });

  it("is no filter where the selection holds none, and nothing where it holds no selection", () => {
    const bare: AnalysisSelection = { ...partsSelection(), outcome: undefined, exposure: undefined, comparator: undefined, filters: [] };
    expect(previewFilters(data, bare)).toEqual([]);
    expect(previewFilters(data, undefined)).toEqual([]);
  });

  it("is nothing to send where a filter holds a value its list does not offer", () => {
    const refused = { ...partsSelection(), filters: [keeps("colour", ["mauve"])] };
    expect(previewFilters(data, refused)).toBeUndefined();
  });

  it("is nothing to send where a filter names a field the schema lacks", () => {
    expect(previewFilters(data, { ...partsSelection(), filters: [keeps("nowhere", ["a"])] })).toBeUndefined();
    expect(previewFilters({ ...data, fields: [] }, partsSelection())).toBeUndefined();
  });

  it("leaves a working filter that holds no value as the selection stood", () => {
    const selection = partsSelection();
    const slot = { kind: "filter", field: "colour" } as const;
    const emptied = panelSelection(selection, slot, selection.filters[0], { ...selection.filters[0]!, values: [] });
    expect(previewFilters(data, emptied)).toEqual(previewFilters(data, selection));
    const added = panelSelection(selection, { kind: "add" }, undefined, keeps("arm", []));
    expect(previewFilters(data, added)).toEqual(previewFilters(data, selection));
  });
});

describe("why a paper is left out", () => {
  const data = partsData();

  it("names each field that dropped it by the schema's label, and any other as another filter", () => {
    expect(reasonOf(data, outcome("paper-1", PaperFilter_Paper_Outcome.Filtered, ["colour"]))).toBe("No row passes colour.");
    expect(reasonOf(data, outcome("paper-1", PaperFilter_Paper_Outcome.Filtered, ["colour", "arm", "gone"]))).toBe("No row passes colour, arm and another filter.");
  });

  it("names a field without its entity's prefix", () => {
    const prefixed = { ...data, fields: data.fields.map((field) => (field.name === "colour" ? { ...field, name: "study.colour" } : field)) };
    expect(reasonOf(prefixed, outcome("paper-1", PaperFilter_Paper_Outcome.Filtered, ["study.colour"]))).toBe("No row passes colour.");
  });

  it("says that no one row passes them all, and that the paper holds no rows", () => {
    expect(reasonOf(data, outcome("paper-1", PaperFilter_Paper_Outcome.NoRow))).toBe("Each filter keeps some of its rows, but no one row passes them all.");
    expect(reasonOf(data, outcome("paper-1", PaperFilter_Paper_Outcome.NoResult))).toBe("It has no rows at this schema version.");
  });
});

describe("the papers a selection keeps", () => {
  const data = partsData();
  const kept = (paperId: string) => outcome(paperId, PaperFilter_Paper_Outcome.Kept);

  it("counts the papers the parts list counts, and lists each paper the preview names, the removed ones not at all", () => {
    const selection = partsSelection();
    const counted = selectionKeeps(data, selection).papers;
    const preview = [...["paper-1", "paper-2", "paper-3", "paper-4"].map(kept), outcome("paper-0", PaperFilter_Paper_Outcome.NoResult)];
    const { kept: n, papers } = paperList(data, selection, preview);
    expect(n).toBe(counted.length);
    expect(papers.filter((paper) => paper.kept).map((paper) => paper.paperId)).toEqual(counted);
    expect(papers.map((paper) => paper.paperId)).toEqual(["paper-1", "paper-2", "paper-3", "paper-4", "paper-0"]);
    expect(papers.at(-1)).toMatchObject({ kept: false, reason: "It has no rows at this schema version." });
    expect(paperList(data, selection, preview.slice(1)).papers.map((paper) => paper.paperId)).not.toContain("paper-1");
  });

  it("keeps every paper that holds a row, with no filter", () => {
    const bare: AnalysisSelection = { ...partsSelection(), outcome: undefined, exposure: undefined, comparator: undefined, filters: [] };
    const { kept: n, papers } = paperList(data, bare, undefined);
    expect([n, papers.length]).toEqual([4, 4]);
  });

  it("leaves out a paper the filters keep when no kept row holds an arm, under Counts", () => {
    const counts = { ...partsSelection(), counts: { events: "events", total: "total" }, exposure: keeps("arm", ["Arm B"]), comparator: keeps("arm", ["Arm A"]), filters: [keeps("group", ["Group 1"])] };
    const left = paperList(data, counts, ["paper-1", "paper-2", "paper-3", "paper-4"].map(kept)).papers.filter((paper) => !paper.kept);
    for (const paper of left) expect(paper.reason).toMatch(/^Kept by the filters, but no kept row holds the (Exposure|Comparator)\./);
    expect(left.length).toBeGreaterThan(0);
  });

  it("says a paper the filters keep is kept only through derived values, where Values is Reported", () => {
    const derived: RunData = { ...data, fields: data.fields.map((field) => (field.name === "colour" ? { ...field, derived: true } : field)) };
    const selection = { ...partsSelection(), filters: [keeps("colour", ["red", "green", "yellow", "purple"])] };
    expect(selectionKeeps(derived, selection).papers).toEqual([]);
    const { papers } = paperList(derived, selection, ["paper-1", "paper-2", "paper-3", "paper-4"].map(kept));
    const keptWithDerived = selectionKeeps(derived, { ...selection, includeDerived: true }).papers;
    expect(keptWithDerived.length).toBeGreaterThan(0);
    for (const paper of papers) expect(paper.reason).toBe(keptWithDerived.includes(paper.paperId) ? `Kept only through values the run derived, and Values is set to ${VALUES.reported}.` : "Kept by the filters, but not counted in the studies.");
    expect(paperList(derived, { ...selection, includeDerived: true }, ["paper-1", "paper-2", "paper-3", "paper-4"].map(kept)).kept).toBe(keptWithDerived.length);
  });

  it("says a paper is left out by a count the run derived, and what to change", () => {
    const fixture = derivedCountsFixture();
    const counted = dataOf(fixture.runs[0]!, "s001", [], fixture.results);
    const selection = fixture.specs.filter((spec) => spec.id === SPEC).at(-1)!.selection!;
    const { kept: n, papers } = paperList(counted, selection, ["p1", "p2"].map(kept));
    expect(n).toBe(0);
    expect(papers.map((paper) => paper.reason)).toEqual(Array(2).fill(`Left out by Counts: its rows hold counts the run derived. ${derivedChange}`));
  });

  it("gives each paper its own reason where a derived count leaves out one paper's rows and another's arm is held by derived values", () => {
    const field = (name: string, entity: string, type: string, vocabulary: string): Field => ({ name, type, entity, description: "", required: false, derived: name !== "e1", vocabulary });
    const row = (paperId: string, entity: string, key: string, parentKey: string, cells: Row["cells"] = {}): Row => ({ paperId, entity, key, parentKey, cells });
    const mixed: RunData = {
      parents: { study: "", arm: "study", cohort: "study" },
      fields: [field("e1", "study", "string", "v1"), field("e2", "study", "string", "v2"), field("n_events", "arm", "integer", ""), field("n_total", "arm", "integer", "")],
      countFields: ["n_events", "n_total"],
      rows: [
        row("p1", "study", "p1/s", "", { e1: ["a"], e2: ["b"] }),
        row("p1", "arm", "p1/a", "p1/s"),
        row("p6", "study", "p6/s", "", { e1: ["a"], e2: ["b"] }),
        row("p6", "cohort", "p6/c", "p6/s"),
      ],
      vocabularies: { v1: [["a", "a"]], v2: [["b", "b"]] },
      terms: runTerms({ vocabularies: [{ name: "v1", entries: [{ id: "a", label: "a" }], retired: [] }, { name: "v2", entries: [{ id: "b", label: "b" }], retired: [] }] }),
    };
    const selection: AnalysisSelection = {
      ...partsSelection(),
      outcome: undefined,
      exposure: keeps("e1", ["a"]),
      comparator: keeps("e2", ["b"]),
      filters: [],
      counts: { events: "n_events", total: "n_total" },
    };
    expect(selectionKeeps(mixed, selection).papers).toEqual([]);
    expect(selectionKeeps(mixed, { ...selection, includeDerived: true }).papers).toEqual(["p1", "p6"]);
    const { papers } = paperList(mixed, selection, ["p1", "p6"].map(kept));
    expect(papers.map((paper) => paper.reason)).toEqual([
      `Left out by Counts: its rows hold counts the run derived. ${derivedChange}`,
      "Kept by the filters, but no kept row holds the Comparator.",
    ]);
  });

  it("says a paper the preview keeps is not counted in the studies where the parts list's rule does not keep it, under any cause above", () => {
    const { papers } = paperList(data, { ...partsSelection(), filters: [keeps("colour", ["purple"]), keeps("result", ["unripe"])] }, ["paper-1", "paper-2", "paper-3", "paper-4"].map(kept));
    const notCounted = papers.filter((paper) => !paper.kept);
    expect(notCounted.length).toBeGreaterThan(0);
    for (const paper of notCounted) expect(paper.reason).toBe("Kept by the filters, but not counted in the studies.");
  });
});
