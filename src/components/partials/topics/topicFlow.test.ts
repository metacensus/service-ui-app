import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activeStageIndex,
  readAnalysisList,
  stageState,
  topicFlowStages,
  writeAnalysisList,
} from "./topicFlow";

const stages = topicFlowStages("t1");

describe("topic flow", () => {
  it("runs Papers, Extraction, Analysis, Workbench, Statements in order", () => {
    expect(stages.map((s) => s.name)).toEqual([
      "Papers",
      "Extraction",
      "Analysis",
      "Workbench",
      "Statements",
    ]);
  });

  it("marks no stage current on the dashboard", () => {
    const active = activeStageIndex(stages, "/topics/t1/topic-dashboard");
    expect(active).toBe(-1);
    expect(stages.map((_, i) => stageState(i, active))).toEqual([
      "future",
      "future",
      "future",
      "future",
      "future",
    ]);
  });

  it("treats every review sub-page as the Extraction stage", () => {
    for (const path of [
      "/topics/t1/topic-review",
      "/topics/t1/topic-review/schema",
      "/topics/t1/topic-review/data",
      "/topics/t1/topic-review/units/u1",
    ]) {
      expect(activeStageIndex(stages, path)).toBe(1);
    }
  });

  it("opens the Extraction stage on Schema, not Results, and keeps it active on Results", () => {
    expect(stages[1].href).toBe("/topics/t1/topic-review/schema");
    expect(activeStageIndex(stages, "/topics/t1/topic-review/results")).toBe(1);
    expect(activeStageIndex(stages, "/topics/t1/topic-review/results/p1")).toBe(1);
  });

  it("opens the Extraction stage on the tab last used there", () => {
    expect(topicFlowStages("t1", {}, undefined, "review")[1].href).toBe("/topics/t1/topic-review");
    expect(topicFlowStages("t1", {}, undefined, "data")[1].href).toBe("/topics/t1/topic-review/data");
  });

  it("marks earlier stages past and later ones future", () => {
    const active = activeStageIndex(stages, "/topics/t1/topic-analysis");
    expect(stages.map((_, i) => stageState(i, active))).toEqual([
      "past",
      "past",
      "current",
      "future",
      "future",
    ]);
  });

  it("treats the Workbench and its explorations as the Workbench stage", () => {
    expect(activeStageIndex(stages, "/topics/t1/topic-workbench")).toBe(3);
    expect(activeStageIndex(stages, "/topics/t1/topic-workbench/new")).toBe(3);
  });

  it("matches a paper detail page to Papers but not a prefix lookalike", () => {
    expect(activeStageIndex(stages, "/topics/t1/topic-papers/p9")).toBe(0);
    expect(activeStageIndex(stages, "/topics/t1/topic-papers-old")).toBe(-1);
  });
});

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  };
};

describe("the Analysis link", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reopens the list address kept for its topic", () => {
    vi.stubGlobal("window", { sessionStorage: memoryStorage() });
    writeAnalysisList("t1", { view: "status", page: 2 });
    expect(readAnalysisList("t1")).toEqual({ view: "status", page: 2 });
    expect(topicFlowStages("t1", readAnalysisList("t1"))[2].search).toEqual({ view: "status", page: 2 });
  });

  it("carries the named run to Extraction and Analysis, over the kept list's run", () => {
    const stages = topicFlowStages("t1", { view: "status", run: "r1" }, "r2");
    expect(stages[1].search).toEqual({ run: "r2" });
    expect(stages[2].search).toEqual({ view: "status", run: "r2" });
    expect(stages[3].search).toBeUndefined();
    expect(topicFlowStages("t1", {})[1].search).toBeUndefined();
  });

  it("opens the bare address for another topic or a bare list", () => {
    vi.stubGlobal("window", { sessionStorage: memoryStorage() });
    writeAnalysisList("t1", { view: "status" });
    expect(readAnalysisList("t2")).toEqual({});
    writeAnalysisList("t1", {});
    expect(readAnalysisList("t1")).toEqual({});
    expect(topicFlowStages("t1", {})[2].search).toBeUndefined();
  });

  it("opens the bare address when storage throws or holds junk", () => {
    const broken = () => {
      throw new Error("denied");
    };
    vi.stubGlobal("window", { sessionStorage: { getItem: broken, setItem: broken, removeItem: broken } });
    expect(readAnalysisList("t1")).toEqual({});
    expect(() => writeAnalysisList("t1", { view: "status" })).not.toThrow();
    vi.stubGlobal("window", { sessionStorage: { ...memoryStorage(), getItem: () => "[1" } });
    expect(readAnalysisList("t1")).toEqual({});
  });

  it("stays the current stage on a question page whatever its query", () => {
    const stages = topicFlowStages("t1", { view: "status" });
    expect(activeStageIndex(stages, "/topics/t1/topic-analysis/questions/q1")).toBe(2);
  });
});
