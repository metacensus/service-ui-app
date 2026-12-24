import { AnalysisFilter_Operator, AnalysisMeasure_Kind, type AnalysisFilter } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { draftFor, type SpecContent } from "../spec/model";
import { selectionChange } from "./drops";
import type { Row, RunData } from "./model";

const row = (paperId: string, key: string, entity: string, cells: Record<string, string[]>, parentKey = ""): Row => ({ paperId, entity, key, parentKey, cells });
const field = (name: string, entity: string) => ({ name, type: "string", entity, description: "", required: false, derived: false, vocabulary: `v.${name}` });

const data: RunData = {
  parents: { group: "", arm: "group" },
  fields: [field("size", "group"), field("dose", "arm")],
  countFields: [],
  defaultCounts: undefined,
  rows: [
    row("p1", "g1", "group", { size: ["big"] }),
    row("p1", "a1", "arm", { dose: ["high"] }, "g1"),
    row("p2", "g2", "group", { size: ["small"] }),
    row("p2", "a2", "arm", {}, "g2"),
    row("p3", "g3", "group", {}),
    row("p3", "a3", "arm", { dose: ["gone"] }, "g3"),
  ],
  vocabularies: { "v.size": [["big", "Big"], ["small", "Small"]], "v.dose": [["high", "High"], ["low", "Low"]] },
  retired: {},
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
    expect(note).toBe("2 studies dropped: the new selection does not keep their rows.");
  });

  it("keeps a study whose row has no value under a NotIn clause", () => {
    const c = content();
    const { patch } = selectionChange(c, data, { filters: [clause("dose", ["low"], AnalysisFilter_Operator.NotIn)] });
    expect(papers(c, patch)).toEqual(["p1", "p2", "p3"]);
    expect(patch.comparability).toBeUndefined();
  });

  it("drops a study the clause's value contradicts under NotIn, and counts a value of no vocabulary entry as none", () => {
    const c = content();
    expect(papers(c, selectionChange(c, data, { filters: [clause("dose", ["high"], AnalysisFilter_Operator.NotIn)] }).patch)).toEqual(["p2", "p3"]);
    expect(papers(c, selectionChange(c, data, { filters: [clause("dose", ["gone"])] }).patch)).toEqual([]);
  });

  it("reads the outcome and an arm's clause the same way, and writes nothing but the selection where all stay", () => {
    const c = content();
    expect(papers(c, selectionChange(c, data, { outcome: clause("size", ["small"]) }).patch)).toEqual(["p2"]);
    expect(papers(c, selectionChange(c, data, { exposure: clause("size", ["big"]) }).patch)).toEqual(["p1"]);
    const same = selectionChange(c, data, { filters: [] });
    expect(same).toEqual({ patch: { selection: { filters: [] } } });
  });

  it("reads each arm row against its own arm under counts", () => {
    const c = content({ counts: { events: "e", total: "t" } });
    c.comparability!.studies = [
      { ...study("p1", ""), exposedRowId: "a1", comparatorRowId: "a2" },
      { ...study("p2", ""), exposedRowId: "a2", comparatorRowId: "a1" },
    ];
    const { patch } = selectionChange(c, data, { exposure: clause("dose", ["high"]), comparator: clause("dose", ["low"]) });
    expect(papers(c, patch)).toEqual([]);
    const kept = selectionChange(c, data, { exposure: clause("dose", ["high"]), comparator: clause("dose", ["low"], AnalysisFilter_Operator.NotIn) });
    expect(papers(c, kept.patch)).toEqual(["p1"]);
  });

  it("drops a left-out study whose rows fail too, and writes the selection alone while the run is unread", () => {
    const c = content();
    expect(papers(c, selectionChange(c, data, { filters: [clause("size", ["big"])] }).patch)).not.toContain("p2");
    expect(selectionChange(c, undefined, { filters: [clause("size", ["big"])] }).patch.comparability).toBeUndefined();
  });
});
