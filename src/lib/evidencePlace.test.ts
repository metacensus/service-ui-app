import { ResultEvidence_Kind } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { placeOf } from "./evidencePlace";

describe("placeOf", () => {
  it("names a table or figure by its kind and number, and a quote by its section", () => {
    expect(placeOf({ kind: ResultEvidence_Kind.Table, ref: "2", at: "Results" })).toBe("Table 2, Results");
    expect(placeOf({ kind: ResultEvidence_Kind.Figure, ref: "", at: "Results" })).toBe("Figure, Results");
    expect(placeOf({ kind: ResultEvidence_Kind.Quote, ref: "", at: "Methods" })).toBe("Methods");
  });

  it("says nothing of an unspecified kind, and nothing where none is given", () => {
    expect(placeOf({ kind: ResultEvidence_Kind.Unspecified, ref: "", at: "Methods" })).toBe("Methods");
    expect(placeOf({ kind: ResultEvidence_Kind.Unspecified, ref: "", at: "" })).toBe("");
  });
});
