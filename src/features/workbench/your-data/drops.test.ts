import { runTerms } from "@metacensus/library-ui";
import { AnalysisFilter_Operator, AnalysisMeasure_Kind, type AnalysisFilter } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { draftFor, type SpecContent } from "../spec/model";
import { selectionChange } from "./drops";
import type { Row, RunData } from "./model";

const row = (paperId: string, key: string, entity: string, cells: Record<string, string[]>, parentKey = ""): Row => ({ paperId, entity, key, parentKey, cells });
const field = (name: string, entity: string) => ({ name, type: "string", entity, description: "", required: false, derived: false, vocabulary: `v.${name}` });

const data: RunData = {
  parents: { group: "", arm: "group" },
  fields: [field("size", "group"), field("dose", "arm"), { ...field("calc", "arm"), derived: true }],
  countFields: [],
  rows: [
    row("p1", "g1", "group", { size: ["big"] }),
    row("p1", "a1", "arm", { dose: ["high"] }, "g1"),
    row("p1", "a1b", "arm", {}, "g1"),
    row("p2", "g2", "group", { size: ["small"] }),
    row("p2", "a2", "arm", {}, "g2"),
    row("p3", "g3", "group", {}),
    row("p3", "a3", "arm", { dose: ["gone"], calc: ["yes"] }, "g3"),
  ],
  vocabularies: { "v.size": [["big", "Big"], ["small", "Small"]], "v.dose": [["high", "High"], ["low", "Low"]], "v.calc": [["yes", "Yes"]] },
  terms: runTerms({
    vocabularies: [
      { name: "v.size", entries: [{ id: "big", label: "Big" }, { id: "small", label: "Small" }], retired: [] },
      { name: "v.dose", entries: [{ id: "high", label: "High" }, { id: "low", label: "Low" }], retired: [] },
      { name: "v.calc", entries: [{ id: "yes", label: "Yes" }], retired: [] },
    ],
  }),
};

const clause = (name: string, values: string[], operator = AnalysisFilter_Operator.In): AnalysisFilter => ({ field: name, operator, values, acts: [] });
type Study = NonNullable<SpecContent["comparability"]>["studies"][number];
const study = (paperId: string, rowId: string) => ({ paperId, rowId, exposedRowId: "", comparatorRowId: "" }) as Study;
const content = (patch: Partial<NonNullable<SpecContent["selection"]>> = {}): SpecContent => ({
  ...draftFor("r", "s"),
  selection: { ...draftFor("r", "s").selection!, measure: AnalysisMeasure_Kind.OddsRatio, ...patch },
  comparability: { variants: [], overlaps: [], studies: [study("p1", "a1"), study("p2", "a2"), study("p3", "a3")], exclusions: [{ paperId: "p2", reason: "" }] as never },
});
const papers = (c: SpecContent, patch: ReturnType<typeof selectionChange>["patch"]) => (patch.comparability?.studies ?? c.comparability!.studies).map((s) => s.paperId);

describe("a selection change", () => {
  it("drops a study whose row has no value under an In clause, reading the nearest ancestor's value", () => {
    const c = content();
    const { patch, note } = selectionChange(c, data, { filters: [clause("size", ["big"])] });
    expect(papers(c, patch)).toEqual(["p1"]);
    expect(patch.comparability?.exclusions).toEqual([]);
    expect(note).toBe("2 studies dropped by the new selection.");
  });

  it("keeps a study whose row has no value under a NotIn clause", () => {
    const c = content();
    const { patch } = selectionChange(c, data, { filters: [clause("dose", ["low"], AnalysisFilter_Operator.NotIn)] });
    expect(papers(c, patch)).toEqual(["p1", "p2", "p3"]);
    expect(patch.comparability).toBeUndefined();
  });

  it("drops a study the clause's value contradicts under NotIn, and reads a term outside the vocabulary as the value it names", () => {
    const c = content();
    expect(papers(c, selectionChange(c, data, { filters: [clause("dose", ["high"], AnalysisFilter_Operator.NotIn)] }).patch)).toEqual(["p2", "p3"]);
    expect(papers(c, selectionChange(c, data, { filters: [clause("dose", ["gone"])] }).patch)).toEqual(["p3"]);
  });

  it("reads an unset operator as NotIn", () => {
    const c = content();
    expect(papers(c, selectionChange(c, data, { filters: [clause("dose", ["high"], AnalysisFilter_Operator.Unspecified)] }).patch)).toEqual(["p2", "p3"]);
  });

  it("drops a study whose key a paper holds twice", () => {
    const twice: RunData = { ...data, rows: [...data.rows, row("p2", "a2", "arm", {}, "g2")] };
    const c = content();
    const filters = [clause("size", ["big"], AnalysisFilter_Operator.NotIn)];
    expect(papers(c, selectionChange(c, data, { filters }).patch)).toEqual(["p2", "p3"]);
    expect(papers(c, selectionChange(c, twice, { filters }).patch)).toEqual(["p3"]);
  });

  it("drops a study whose parent a paper holds twice", () => {
    const rows = data.rows.map((r) => (r.key === "g3" ? row("p3", "g3", "group", { size: ["small"] }) : r));
    const once: RunData = { ...data, rows };
    const twice: RunData = { ...data, rows: [...rows, row("p3", "g3", "group", { size: ["small"] })] };
    const c = content();
    const filters = [clause("size", ["big"], AnalysisFilter_Operator.NotIn)];
    expect(papers(c, selectionChange(c, once, { filters }).patch)).toEqual(["p2", "p3"]);
    expect(papers(c, selectionChange(c, twice, { filters }).patch)).toEqual(["p2"]);
  });

  it("reads the outcome and an arm's clause the same way, and writes nothing but the selection where all stay", () => {
    const c = content();
    expect(papers(c, selectionChange(c, data, { outcome: clause("size", ["small"]) }).patch)).toEqual(["p2"]);
    expect(papers(c, selectionChange(c, data, { exposure: clause("size", ["big"]) }).patch)).toEqual(["p1"]);
    expect(selectionChange(c, data, { filters: [] })).toEqual({ patch: { selection: { filters: [] } } });
  });

  it("reads each arm row against its own arm under counts", () => {
    const c = content({ counts: { events: "e", total: "t" } });
    c.comparability!.studies = [
      { ...study("p1", ""), exposedRowId: "a1", comparatorRowId: "a1b" },
      { ...study("p2", ""), exposedRowId: "a2", comparatorRowId: "a2" },
    ];
    const { patch } = selectionChange(c, data, { exposure: clause("dose", ["high"]), comparator: clause("dose", ["low"]) });
    expect(papers(c, patch)).toEqual([]);
    const kept = selectionChange(c, data, { exposure: clause("dose", ["high"]), comparator: clause("dose", ["low"], AnalysisFilter_Operator.NotIn) });
    expect(papers(c, kept.patch)).toEqual(["p1"]);
  });

  it("drops a left-out study whose row fails, with its exclusion", () => {
    const c = content();
    const { patch } = selectionChange(c, data, { filters: [clause("size", ["small"])] });
    expect(papers(c, patch)).toEqual(["p2"]);
    expect(patch.comparability?.exclusions).toHaveLength(1);
    expect(selectionChange(c, data, { filters: [clause("size", ["big"])] }).patch.comparability?.exclusions).toEqual([]);
  });

  it("drops a study when one arm row alone fails under counts", () => {
    const c = content({ counts: { events: "e", total: "t" } });
    c.comparability!.studies = [{ ...study("p1", ""), exposedRowId: "a1", comparatorRowId: "a1" }];
    expect(papers(c, selectionChange(c, data, { exposure: clause("dose", ["high"]), comparator: clause("dose", ["high"]) }).patch)).toEqual(["p1"]);
    expect(papers(c, selectionChange(c, data, { exposure: clause("dose", ["high"]), comparator: clause("dose", ["low"]) }).patch)).toEqual([]);
  });

  it("drops a study whose row the run does not hold, or holds under another paper", () => {
    const c = content();
    c.comparability!.studies = [study("p1", "nowhere"), study("p1", "a2")];
    expect(papers(c, selectionChange(c, data, { filters: [] }).patch)).toEqual([]);
  });

  it("reads a derived value whatever Values is set to", () => {
    const c = content({ includeDerived: false });
    expect(papers(c, selectionChange(c, data, { filters: [clause("calc", ["yes"])] }).patch)).toEqual(["p3"]);
  });

  it("writes nothing without a selection, and the selection alone while the run is unread", () => {
    expect(selectionChange({ ...content(), selection: undefined }, data, {})).toEqual({ patch: {} });
    expect(selectionChange(content(), undefined, { filters: [clause("size", ["big"])] }).patch.comparability).toBeUndefined();
  });
});
