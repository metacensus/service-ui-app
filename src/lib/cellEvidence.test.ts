import { describe, expect, it } from "vitest";
import { cellEvidenceKeys } from "./cellEvidence";

describe("cellEvidenceKeys", () => {
  it("is the cell's own keys, then each rule's, each once", () => {
    expect(
      cellEvidenceKeys({
        evidenceKeys: ["a", "b"],
        derivations: [
          { rule: "r", version: "1", fields: [], evidenceKeys: ["b", "c"] },
          { rule: "s", version: "", fields: [], evidenceKeys: ["c", "d"] },
        ],
      }),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("is the cell's own where the cell names no rule", () => {
    expect(cellEvidenceKeys({ evidenceKeys: ["a"] })).toEqual(["a"]);
    expect(cellEvidenceKeys({ evidenceKeys: [], derivations: [] })).toEqual([]);
  });
});
