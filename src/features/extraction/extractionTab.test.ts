import { describe, expect, it, vi } from "vitest";
import { extractionTabPath, parseExtractionTab, readExtractionTab, tabOfPath, writeExtractionTab } from "./extractionTab";

const store = (initial?: string) => {
  const items = new Map<string, string>(initial ? [["metacensus:extraction-tab:t1", initial]] : []);
  return { items, getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
};

describe("extraction tab", () => {
  it("parses only the four tabs", () => {
    for (const tab of ["review", "results", "data", "schema"]) expect(parseExtractionTab(tab)).toBe(tab);
    expect(parseExtractionTab("units")).toBeNull();
    expect(parseExtractionTab(3)).toBeNull();
    expect(parseExtractionTab(null)).toBeNull();
  });

  it("builds each tab's path, Review by default", () => {
    expect(extractionTabPath("t1")).toBe("/topics/t1/topic-review");
    expect(extractionTabPath("t1", "results")).toBe("/topics/t1/topic-review/results");
    expect(extractionTabPath("t1", "data")).toBe("/topics/t1/topic-review/data");
    expect(extractionTabPath("t1", "schema")).toBe("/topics/t1/topic-review/schema");
  });

  it("finds the tab a path is under", () => {
    const at = (p: string) => tabOfPath(p, "t1");
    expect(at("/topics/t1/topic-review")).toBe("review");
    expect(at("/topics/t1/topic-review/units/u1")).toBe("review");
    expect(at("/topics/t1/topic-review/results")).toBe("results");
    expect(at("/topics/t1/topic-review/results/p1")).toBe("results");
    expect(at("/topics/t1/topic-review/data")).toBe("data");
    expect(at("/topics/t1/topic-review/schema")).toBe("schema");
    expect(at("/topics/t2/topic-review/data")).toBeNull();
    expect(at("/topics/t1/topic-papers")).toBeNull();
  });

  it("reads Review when nothing usable is kept", () => {
    expect(readExtractionTab("t1", () => store())).toBe("review");
    expect(readExtractionTab("t1", () => store("garbage"))).toBe("review");
    expect(readExtractionTab("t1", () => store("data"))).toBe("data");
    expect(readExtractionTab("t2", () => store("data"))).toBe("review");
  });

  it("reads Review where touching storage throws", () => {
    expect(readExtractionTab("t1", () => { throw new Error("denied"); })).toBe("review");
    expect(readExtractionTab("t1", () => ({ getItem: () => { throw new Error("denied"); } }))).toBe("review");
  });

  it("writes under the topic's key", () => {
    const s = store();
    writeExtractionTab("t1", "data", () => s);
    expect(s.items.get("metacensus:extraction-tab:t1")).toBe("data");
  });

  it("writes nothing where touching storage throws", () => {
    expect(() => writeExtractionTab("t1", "data", () => { throw new Error("denied"); })).not.toThrow();
    const failing = { setItem: vi.fn(() => { throw new Error("quota"); }) };
    expect(() => writeExtractionTab("t1", "data", () => failing)).not.toThrow();
  });
});
