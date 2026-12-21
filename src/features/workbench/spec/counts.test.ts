import type { AnalysisComparability, RunFrame_Entity } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { countFieldsOf, countsChange, countsMisfits, defaultCounts } from "./counts";
import { draftFor } from "./model";

const entity = (name: string, fields: [string, string][]): RunFrame_Entity => ({
  name,
  parent: "",
  key: [],
  fields: fields.map(([field, type]) => ({
    name: field,
    type,
    description: "",
    mode: "stated",
    required: false,
    vocabulary: "",
    printedField: "",
    missingReasons: [],
  })),
});

describe("counts fields", () => {
  const study = entity("study", [["design", "string"], ["participants", "integer"], ["year", "number"]]);
  const arm = entity("arm", [["label", "string"], ["n", "integer"], ["cases", "quantity"], ["dose", "number"]]);

  it("are the integer and quantity fields", () => {
    expect(countFieldsOf([study, arm])).toEqual(["participants", "n", "cases"]);
  });

  it("name a field two entities hold once", () => {
    expect(countFieldsOf([arm, entity("cohort", [["n", "integer"], ["deaths", "integer"]])])).toEqual(["n", "cases", "deaths"]);
  });

  it("default to the last entity holding two, events by its name and the total by its", () => {
    expect(defaultCounts([study, arm])).toEqual({ events: "cases", total: "n" });
    expect(defaultCounts([arm, study])).toEqual({ events: "cases", total: "n" });
  });

  it("default to the last entity that names an events field, over a later one that only holds counts", () => {
    const arm2 = entity("arm", [["events", "integer"], ["non_events", "integer"], ["n", "integer"]]);
    const result = entity("result", [["ordinal", "integer"], ["estimate", "quantity"]]);
    expect(defaultCounts([arm2, result])).toEqual({ events: "events", total: "n" });
  });

  it("name events loosely, and never by a non-events or percent field", () => {
    const result = entity("result", [["ordinal", "integer"], ["estimate", "quantity"]]);
    const arm2 = entity("arm", [["non_events", "integer"], ["event_count", "integer"], ["sample_size", "integer"]]);
    expect(defaultCounts([arm2, result])).toEqual({ events: "event_count", total: "sample_size" });
  });

  it("take a denominator as the total", () => {
    const arm2 = entity("arm", [["ordinal", "integer"], ["events", "integer"], ["denominator", "integer"], ["non_events", "integer"]]);
    expect(defaultCounts([arm2])).toEqual({ events: "events", total: "denominator" });
  });

  it("default to the first two when none is named for events or a total", () => {
    expect(defaultCounts([entity("arm", [["a", "integer"], ["b", "integer"], ["c", "integer"]])])).toEqual({ events: "a", total: "b" });
  });

  it("are not defaulted when no entity holds two", () => {
    expect(defaultCounts([study, entity("arm", [["label", "string"]])])).toBeUndefined();
  });
});

describe("the studies counts can't read", () => {
  const data = {
    rows: [
      { key: "a1", entity: "arm" },
      { key: "a2", entity: "arm" },
      { key: "c1", entity: "cohort" },
      { key: "c2", entity: "cohort" },
    ],
    fields: [
      { name: "n_events", entity: "arm", type: "integer" },
      { name: "n_total", entity: "arm", type: "integer" },
      { name: "n_other", entity: "arm", type: "string" },
      { name: "n_events", entity: "cohort", type: "integer" },
      { name: "n_total", entity: "cohort", type: "quantity" },
      { name: "cases", entity: "cohort", type: "integer" },
    ],
  };
  const study = (paperId: string, exposedRowId: string, comparatorRowId: string, rowId = "") => ({ paperId, rowId, why: "", acts: [], exposedRowId, comparatorRowId });
  const comparability = (studies: AnalysisComparability["studies"], left: string[] = []): AnalysisComparability => ({
    variants: [],
    overlaps: [],
    studies,
    exclusions: left.map((paperId) => ({ paperId, why: "", acts: [] })),
  });

  it("are none with no studies, or studies whose rows hold both fields as counts", () => {
    expect(countsMisfits(data, undefined, { events: "n_events", total: "n_total" })).toEqual([]);
    expect(countsMisfits(data, comparability([study("p1", "a1", "a2"), study("p2", "c1", "c2")]), { events: "n_events", total: "n_total" })).toEqual([]);
  });

  it("name a field both rows lack, with the count fields the rows hold, and a left-out study among them", () => {
    expect(countsMisfits(data, comparability([study("p1", "a1", "a2"), study("p2", "c1", "c2")], ["p1"]), { events: "cases", total: "n_total" })).toEqual([
      { paperId: "p1", leftOut: true, reason: { kind: "missing", field: "cases", rows: "both", held: ["n_events", "n_total"] } },
    ]);
  });

  it("say when one of the two rows lacks the field", () => {
    expect(countsMisfits(data, comparability([study("p1", "a1", "c2")]), { events: "cases", total: "n_total" })).toEqual([
      { paperId: "p1", leftOut: false, reason: { kind: "missing", field: "cases", rows: "one", held: ["n_events", "n_total"] } },
    ]);
  });

  it("name a field the rows hold, but not as a count", () => {
    expect(countsMisfits(data, comparability([study("p1", "a1", "a2")]), { events: "n_events", total: "n_other" })).toEqual([
      { paperId: "p1", leftOut: false, reason: { kind: "notCount", field: "n_other", rows: "both" } },
    ]);
  });

  it("under counts, name a study that names one row; without counts, one that names a row for each group", () => {
    const one = comparability([study("p1", "", "", "a1")]);
    const two = comparability([study("p1", "a1", "a2")]);
    expect(countsMisfits(data, one, { events: "n_events", total: "n_total" })).toEqual([{ paperId: "p1", leftOut: false, reason: { kind: "oneRow" } }]);
    expect(countsMisfits(data, two, undefined)).toEqual([{ paperId: "p1", leftOut: false, reason: { kind: "twoRows" } }]);
    expect(countsMisfits(data, one, undefined)).toEqual([]);
  });

  it("leave out a study whose row the run does not hold", () => {
    expect(countsMisfits(data, comparability([study("p1", "a1", "gone")]), { events: "cases", total: "n_total" })).toEqual([]);
  });
});

describe("a change of counts", () => {
  const content = {
    ...draftFor("run-1", "s001"),
    comparability: {
      variants: [],
      studies: ["p1", "p2"].map((paperId) => ({ paperId, rowId: "", why: "", acts: [], exposedRowId: `${paperId}-e`, comparatorRowId: `${paperId}-c` })),
      overlaps: [{ keptPaperId: "p1", droppedPaperId: "p2", why: "", acts: [] }],
      exclusions: [{ paperId: "p2", why: "", acts: [] }],
    },
  };

  it("sets the pair alone when it removes nothing", () => {
    expect(countsChange(content, { events: "a", total: "b" }, [])).toEqual({ selection: { counts: { events: "a", total: "b" } } });
  });

  it("removes the named studies from the studies and the exclusions, and keeps the overlaps", () => {
    const patch = countsChange(content, undefined, ["p2"]);
    expect(patch.selection).toEqual({ counts: undefined });
    expect(patch.comparability?.studies?.map((s) => s.paperId)).toEqual(["p1"]);
    expect(patch.comparability?.exclusions).toEqual([]);
    expect(patch.comparability).not.toHaveProperty("overlaps");
  });
});
