import { ResultEvidence_Kind } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { RESULT_FIELDS } from "@/features/reviewer-workspace/model/drilldown/fieldMap";
import { FixtureBuilder } from "../fake/fixtures";
import { PASSAGE, sourcedFixture } from "./fixtures";
import { quoteOf, soughtOf, sourceOf, sourceReads, whereOf, type SourceContext } from "./model";

const fixture = sourcedFixture();
const context: SourceContext = {
  analysis: fixture.analyses[0],
  run: fixture.runs[0],
  results: new Map(fixture.results.map((r) => [r.paperId, r])),
};
const name = (paperId: string) => `Paper ${paperId}`;

describe("a sourced value", () => {
  it("pooled, reads as its estimate and interval, computed from the studies and printed nowhere", () => {
    expect(sourceOf("s1/estimate", context)).toEqual({
      label: "Pooled odds ratio",
      value: "1.80 (95% CI 1.30 to 2.40)",
      how: "Pooled by step s1 from 3 studies",
      printed: [],
      rests: [],
      sought: [],
    });
  });

  it("of a study, is rebuilt from the cells it names, and printed where they rest", () => {
    const source = sourceOf("s0/ci95_upper/p1", context)!;
    expect(source).toMatchObject({ label: "Odds ratio", paperId: "p1", value: "1.80 (95% CI 1.10 to 2.90)", how: "Rebuilt by step s0 from the row's effect size" });
    expect(source.printed.map((p) => [p.paperId, whereOf(p.evidence)])).toEqual([["p1", "Table 2, Row 1, odds ratio"]]);
    expect(source.rests).toEqual([]);
    // Focus mode searches for the cell as the paper prints it, not the receipt's two places.
    expect(soughtOf(source, source.printed[0]!)).toEqual([PASSAGE, "1.8"]);
    expect(sourceOf("s1/weight/p1", context)).toMatchObject({ label: "Weight", paperId: "p1", value: "0.41", printed: [] });
  });

  it("takes a value's step from its reference: a study's from the effect sizes, a weight's from its pool", () => {
    const only = (reference: string) => sourceOf(reference, context)!.how;
    expect(only("s0/ci95_upper/p1")).toMatch(/^Rebuilt by step s0 /);
    expect(only("s1/weight/p1")).toBe("Weighed by step s1");
    expect(only("s1/ci95_lower")).toBe("Pooled by step s1 from 3 studies");
  });

  it("names the second pool of a result with two, not the first", () => {
    const [two] = new FixtureBuilder().spec("s").analysis("t", "s", "TwoEstimates").build().analyses;
    const how = (reference: string) => sourceOf(reference, { analysis: two, results: new Map() })!.how;
    expect(how("s3/estimate")).toBe("Pooled by step s3 from 3 studies");
    expect(how("s3/weight/paper-1")).toBe("Weighed by step s3");
  });

  it("any other value of the receipt says the step that recorded it", () => {
    expect(sourceOf("s1/i_squared", context)).toEqual({ label: "i squared", value: "12.50", how: "Recorded by step s1", printed: [], rests: [], sought: [] });
  });

  it("a row's cell reads as printed, says how its field is obtained, and where it rests", () => {
    const source = sourceOf(`p1-0/${RESULT_FIELDS.estimate}`, context)!;
    expect(source).toMatchObject({ paperId: "p1", value: "1.8", how: "Printed in the paper" });
    expect(source.printed.map((p) => p.evidence.text)).toEqual([PASSAGE]);
    expect(source.rests).toEqual([]);
    expect(soughtOf(source, source.printed[0]!)).toEqual([PASSAGE, "1.8"]);
  });

  it("has no source until what names it is read", () => {
    expect(sourceOf("s1/estimate", { results: new Map() })).toBeUndefined();
    expect(sourceOf("p9-0/estimate", context)).toBeUndefined();
    // A study's estimate rests on its paper's cells, so it waits for the paper's result.
    expect(sourceOf("s0/estimate/p1", { analysis: context.analysis, results: new Map() })).toBeUndefined();
  });

  it("is quoted to the agent by its study and what it measures, as it reads", () => {
    expect(quoteOf(sourceOf("s0/estimate/p2", context)!, name)).toEqual({ element: "Paper p2, Odds ratio", text: "2.10 (95% CI 1.20 to 3.70)" });
    expect(quoteOf(sourceOf("s1/estimate", context)!, name)).toEqual({ element: "Pooled odds ratio", text: "1.80 (95% CI 1.30 to 2.40)" });
  });
});

describe("where a place is", () => {
  const at = (kind: ResultEvidence_Kind, ref: string, where: string) => whereOf({ key: "k", kind, ref, at: where, text: "" });

  it("names its table or figure as the paper numbers it, then where in it", () => {
    expect(at(ResultEvidence_Kind.Table, "3", "row 2")).toBe("Table 3, row 2");
    expect(at(ResultEvidence_Kind.Figure, "1B", "")).toBe("Figure 1B");
    expect(at(ResultEvidence_Kind.Quote, "", "Methods")).toBe("Methods");
    expect(at(ResultEvidence_Kind.Quote, "", "")).toBe("The paper's text");
  });
});

describe("what a result's values are read against", () => {
  const analysis = fixture.analyses[0]!;
  const latest = fixture.specs.at(-1)!;

  it("is the run and schema of the revision the analysis ran from, not the spec in view", () => {
    const older = { ...latest, selection: { ...latest.selection!, runId: "r-older", schemaVersion: "v-older" } };
    expect(sourceReads("t1", analysis, older)).toMatchObject({ topicId: "t1", runId: "r-older", schemaVersion: "v-older", analysis });
  });

  it("reads only the papers its pooled studies rest on", () => {
    expect(sourceReads("t1", analysis, latest).paperIds).toEqual(["p1", "p2", "p5"]);
    expect(sourceReads("t1", undefined, undefined)).toMatchObject({ runId: undefined, paperIds: [] });
  });
});

describe("a row's cell whose rules used the passages", () => {
  it("rests on them, and prints none of its own", () => {
    const ruled = new Map(
      [...context.results].map(([id, result]) => [
        id,
        {
          ...result,
          rows: result.rows.map((row) => ({
            ...row,
            cells: row.cells.map((cell) => ({ ...cell, evidenceKeys: [], derivations: [{ rule: "total_from_arms", version: "1", evidenceKeys: cell.evidenceKeys }] })),
          })),
        },
      ]),
    );
    const source = sourceOf(`p1-0/${RESULT_FIELDS.estimate}`, { ...context, results: ruled })!;
    expect(source.printed).toEqual([]);
    expect(source.rests.map((p) => p.evidence.text)).toEqual([PASSAGE]);
  });

  it("rests a study's rebuilt estimate on the passages its cells' rules used", () => {
    const ruled = new Map(
      [...context.results].map(([id, result]) => [
        id,
        { ...result, rows: result.rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell, evidenceKeys: [], derivations: [{ rule: "r", version: "1", evidenceKeys: cell.evidenceKeys }] })) })) },
      ]),
    );
    const source = sourceOf("s0/ci95_upper/p1", { ...context, results: ruled })!;
    expect(source.printed).toEqual([]);
    expect(source.rests.map((p) => p.evidence.text)).toEqual([PASSAGE]);
  });

  /** The context where each study's estimate is rebuilt from `from` (cells of its row), the second cell, `extra`, resting on what the first prints. */
  const rebuilt = (from: (cell: { rowId: string; field: string }) => { rowId: string; field: string }[], extra: boolean) => {
    const results = new Map(
      [...context.results].map(([id, result]) => [
        id,
        {
          ...result,
          rows: result.rows.map((row) => {
            const own = row.cells.find((c) => c.field === RESULT_FIELDS.estimate);
            if (!own) return row;
            const second = { ...own, field: "second", evidenceKeys: [], derivations: [{ rule: "r", version: "1", evidenceKeys: own.evidenceKeys }] };
            return { ...row, cells: extra ? [...row.cells, second] : row.cells.map((c) => (c === own ? { ...second, field: own.field } : c)) };
          }),
        },
      ]),
    );
    const analysis = structuredClone(context.analysis!);
    for (const finding of analysis.findings) for (const row of finding.pooledEstimate?.rows ?? []) row.from = from({ rowId: row.rowId, field: RESULT_FIELDS.estimate });
    return { ...context, analysis, results };
  };

  it("counts a passage once, though several cells rest on it", () => {
    const twice = rebuilt((cell) => [cell, cell], false);
    expect(sourceOf("s0/ci95_upper/p1", twice)!.rests.map((p) => p.evidence.text)).toEqual([PASSAGE]);
  });

  it("drops a passage the paper prints as it stands", () => {
    const both = rebuilt((cell) => [cell, { ...cell, field: "second" }], true);
    const source = sourceOf("s0/ci95_upper/p1", both)!;
    expect(source.printed.map((p) => p.evidence.text)).toEqual([PASSAGE]);
    expect(source.rests).toEqual([]);
  });

  it("is searched for by its own words, never by the value", () => {
    const ruled = new Map(
      [...context.results].map(([id, result]) => [
        id,
        { ...result, rows: result.rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell, evidenceKeys: [], derivations: [{ rule: "r", version: "1", evidenceKeys: cell.evidenceKeys }] })) })) },
      ]),
    );
    const source = sourceOf(`p1-0/${RESULT_FIELDS.estimate}`, { ...context, results: ruled })!;
    expect(source.sought.length).toBeGreaterThan(0);
    expect(soughtOf(source, source.rests[0]!)).toEqual([PASSAGE]);
  });
});
