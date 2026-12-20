import { describe, expect, it } from "vitest";
import { frameName, shortDigest, strayLine } from "./schemaFrames";

describe("frameName", () => {
  it("names a schema by its label and the first eight hex characters of its digest", () => {
    expect(shortDigest("sha256:11fa67f990097f86")).toBe("11fa67f9");
    expect(frameName({ version: "s002", sha256: "sha256:3f9a1c7e5b" })).toBe("s002 · 3f9a1c7e");
  });
});

describe("strayLine", () => {
  it("is empty when nothing is stray", () => {
    expect(strayLine({ results: 0, rows: 0 })).toBe("");
  });

  it("counts each kind, in the singular where there is one", () => {
    expect(strayLine({ results: 1, rows: 0 })).toBe("1 result names a schema this run does not hold.");
    expect(strayLine({ results: 3, rows: 2 })).toBe(
      "3 results name a schema this run does not hold; 2 rows belong to no entity of its schema."
    );
  });
});
