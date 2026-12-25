import { AnalysisSandbox_Kind } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { latestSpecs, sampleFixture } from "../fake/fixtures";
import {
  dataSetCounts,
  dataSetOf,
  explorations,
  forWhose,
  sandboxLabel,
  sandboxOf,
  specTarget,
  startContent,
} from "./model";

const { specs, analyses, runs, results } = sampleFixture();
const all = explorations(latestSpecs({ specs }), analyses);

describe("explorations", () => {
  it("lists the newest first, each with its run, latest sandbox, completed results and owner", () => {
    expect(all.map((e) => [e.id, e.runId, e.sandbox, e.results, e.ownerId])).toEqual([
      ["as3", "run-1", AnalysisSandbox_Kind.StatsPython, 1, "u1"],
      ["as2", "run-1", AnalysisSandbox_Kind.StatsPython, 1, "u2"],
      ["as1", "run-1", undefined, 0, "u1"],
    ]);
  });

  it("names a spec by its question", () => {
    expect(all.map((e) => e.name)).toEqual(["One study only", "Risk by dose", "Does the variant raise toxicity?"]);
  });

  it("shows the caller's alone under Yours and all under Everyone's", () => {
    expect(forWhose(all, "yours", "u1").map((e) => e.id)).toEqual(["as3", "as1"]);
    expect(forWhose(all, "everyones", "u1")).toHaveLength(3);
    expect(forWhose(all, "yours", undefined)).toEqual([]);
  });
});

describe("data sets and sandboxes", () => {
  it("counts rows, fields and papers, leaving out what the app does not hold", () => {
    expect(dataSetCounts({ runId: "r", name: "n", rows: 12556, fields: 1, papers: 43 })).toBe("12,556 rows · 1 field · 43 papers");
    expect(dataSetCounts({ runId: "r", name: "n", papers: 2 })).toBe("2 papers");
    expect(dataSetCounts({ runId: "r", name: "n" })).toBe("");
  });

  it("reads a sandbox from the address only when it is one", () => {
    expect([sandboxOf("python"), sandboxOf("r"), sandboxOf("julia"), sandboxOf(undefined)]).toEqual(["python", "r", undefined, undefined]);
    expect(sandboxLabel(AnalysisSandbox_Kind.StatsR)).toBe("R");
    expect(sandboxLabel(AnalysisSandbox_Kind.Unspecified)).toBeUndefined();
  });
});

describe("a data set from a run", () => {
  const summaries = (id: string) => results.filter((r) => r.runId === id).map((r) => ({ ...r, rows: r.rows.length }));

  it("counts the papers the run extracted, the fields of every schema it adopted and the rows of its results", () => {
    expect(dataSetOf(runs[0]!, summaries("run-1"))).toEqual({ runId: "run-1", name: "PLUGS2 run 1", papers: 4, fields: 3, rows: 9, schemaVersion: "s001" });
    expect(dataSetOf(runs[1]!, summaries("run-2"))).toEqual({ runId: "run-2", name: "PLUGS2 run 2", papers: 1, fields: 1, rows: 1, schemaVersion: expect.any(String) });
  });

  it("counts a field set in an earlier schema version", () => {
    const frame = (sha256: string, ...names: string[]) => ({ version: sha256, sha256, entities: [{ name: "arm", parent: "", key: [], fields: names.map((name) => ({ name })) }] });
    const earlier = { ...runs[0]!, frames: [frame("a", "label", "n"), frame("b", "n", "events")] } as unknown as typeof runs[0];
    expect(dataSetOf(earlier!).fields).toBe(3);
  });

  it("leaves out the rows until the results are read, and the fields of a run with no schema version", () => {
    const bare = { ...runs[0]!, frames: [] };
    expect(dataSetOf(bare)).toEqual({ runId: "run-1", name: "PLUGS2 run 1", papers: 4, fields: undefined, rows: undefined });
  });
});

describe("what Start creates and where it goes", () => {
  it("creates the run at its latest schema version, in the sandbox chosen, with the frame's counts and an empty question", () => {
    const dataSet = { runId: "run-2", name: "R", schemaVersion: "s002", counts: { events: "events", total: "total" } };
    expect(startContent(dataSet, "r")).toMatchObject({
      question: "",
      sandbox: AnalysisSandbox_Kind.StatsR,
      selection: { runId: "run-2", schemaVersion: "s002", counts: { events: "events", total: "total" } },
    });
    expect(startContent(dataSet, "r").selection?.outcome).toBeUndefined();
  });

  it("opens the exploration at its spec's id", () => {
    expect(specTarget("t1", "as-new-1", undefined)).toEqual({
      to: "/topics/$topicId/topic-workbench/$analysisSpecId",
      params: { topicId: "t1", analysisSpecId: "as-new-1" },
      search: { sandbox: undefined },
    });
  });

  it("names a spec with no question yet New exploration", () => {
    const [spec] = specs;
    expect(explorations([{ ...spec!, question: "" }], []).map((e) => e.name)).toEqual(["New exploration"]);
  });
});
