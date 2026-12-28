import { ResultEvidence_Kind, Value_Kind } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { describe, expect, it } from "vitest";
import { FixtureBuilder } from "../fake/fixtures";
import { EFFECT } from "../studies/fixtures";
import { PASSAGE, sourcedFixture } from "./fixtures";
import { termsOf } from "@/features/extraction";
import { quoteOf, soughtOf, sourceOf, sourceReads, whereOf, type SourceContext } from "./model";

const fixture = sourcedFixture();
const context: SourceContext = {
  analysis: fixture.analyses[0],
  run: fixture.runs[0],
  terms: termsOf(fixture.runs[0], fixture.vocabularies),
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
      names: { analysisId: "an-sourced", step: "s1", ref: "s1/estimate" },
    });
  });

  it("of a cell, says a field the frame derives was derived by a rule, whatever its mode names", () => {
    const [run] = fixture.runs;
    const asRead = { ...run, frames: run.frames.map((frame) => ({ ...frame, entities: frame.entities.map((e) => ({ ...e, fields: e.fields.map((f) => (f.name === EFFECT ? { ...f, mode: "read" } : f)) })) })) };
    const derived = { ...context, run: asRead, terms: termsOf(asRead, fixture.vocabularies) };
    expect(sourceOf(`p1-0/${EFFECT}`, derived)).toMatchObject({ how: "Derived by a rule" });
  });

  it("of a study, is rebuilt from the cells it names, and printed where they rest", () => {
    const source = sourceOf("s0/ci95_upper/p1", context)!;
    expect(source).toMatchObject({ label: "Odds ratio", paperId: "p1", value: "1.80 (95% CI 1.10 to 2.90)", how: "Rebuilt by step s0 from the row's estimate" });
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
    const how = (reference: string) => sourceOf(reference, { analysis: two, results: new Map(), terms: context.terms })!.how;
    expect(how("s3/estimate")).toBe("Pooled by step s3 from 3 studies");
    expect(how("s3/weight/paper-1")).toBe("Weighed by step s3");
  });

  it("any other value of the receipt says the step that recorded it", () => {
    expect(sourceOf("s1/i_squared", context)).toEqual({ label: "i squared", value: "12.50", how: "Recorded by step s1", printed: [], rests: [], sought: [], names: { analysisId: "an-sourced", step: "s1", ref: "s1/i_squared" } });
  });

  it("names its analysis, the step its reference begins with, and the reference", () => {
    const named = (reference: string) => sourceOf(reference, context)!.names;
    expect(named("s1/estimate")).toEqual({ analysisId: "an-sourced", step: "s1", ref: "s1/estimate" });
    expect(named("s0/estimate/p1")).toEqual({ analysisId: "an-sourced", step: "s0", ref: "s0/estimate/p1" });
    expect(named("s1/weight/p1")).toEqual({ analysisId: "an-sourced", step: "s1", ref: "s1/weight/p1" });
    expect(named("s1/tau_squared")).toEqual({ analysisId: "an-sourced", step: "s1", ref: "s1/tau_squared" });
  });

  it("a row's cell reads as printed, says how its field is obtained, and where it rests", () => {
    const source = sourceOf(`p1-0/${EFFECT}`, context)!;
    expect(source).toMatchObject({ paperId: "p1", value: "1.8", how: "Printed in the paper, checked by a rule" });
    expect(source.printed.map((p) => p.evidence.text)).toEqual([PASSAGE]);
    expect(source.rests).toEqual([]);
    expect(soughtOf(source, source.printed[0]!)).toEqual([PASSAGE, "1.8"]);
  });

  it("reads a cell's retired term and its field's name in the run's words", () => {
    const entity = fixture.results[0]!.rows[0]!.entity;
    const field = `${entity}.shade`;
    const term = { kind: Value_Kind.Term, text: "", number: "", flag: false, term: { vocabulary: "colour", id: "scarlet", printed: "" }, missing: "" };
    const results = new Map(
      [...context.results].map(([id, result]) => [
        id,
        { ...result, rows: result.rows.map((row) => ({ ...row, cells: [...row.cells, { field, values: [term], evidenceKeys: [], derivations: [] }] })) },
      ]),
    );
    const terms = runTerms({
      vocabularies: [{ name: "colour", entries: [{ id: "crimson", label: "Crimson" }], retired: [{ oldId: "scarlet", reason: "duplicate", replacedBy: "crimson" }] }],
    });
    const source = sourceOf(`p1-0/${field}`, { ...context, results, terms })!;
    expect(source).toMatchObject({ label: "shade", value: "Crimson" });
    expect(JSON.stringify([source.label, source.value, source.how, source.sought])).not.toMatch(/scarlet|finding\./);
  });

  it("has no source until what names it is read", () => {
    expect(sourceOf("s1/estimate", { results: new Map(), terms: context.terms })).toBeUndefined();
    expect(sourceOf("p9-0/estimate", context)).toBeUndefined();
    // A study's estimate rests on its paper's cells, so it waits for the paper's result.
    expect(sourceOf("s0/estimate/p1", { analysis: context.analysis, results: new Map(), terms: context.terms })).toBeUndefined();
  });

  it("is quoted to the agent by its study and what it measures, as it reads", () => {
    expect(quoteOf(sourceOf("s0/estimate/p2", context)!, name)).toEqual({ element: "Paper p2, Odds ratio", text: "2.10 (95% CI 1.20 to 3.70)", names: { analysisId: "an-sourced", step: "s0", ref: "s0/estimate/p2" } });
    expect(quoteOf(sourceOf("s1/estimate", context)!, name)).toEqual({ element: "Pooled odds ratio", text: "1.80 (95% CI 1.30 to 2.40)", names: { analysisId: "an-sourced", step: "s1", ref: "s1/estimate" } });
  });

  it("is quoted under the row and field of a cell", () => {
    expect(quoteOf(sourceOf(`p1-0/${EFFECT}`, context)!, name).names).toEqual({ cell: { rowId: "p1-0", field: EFFECT } });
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
  /** Every cell's evidence moved into a rule's: its passages are rested on and printed by none. */
  const ruled = {
    ...context,
    results: new Map(
      [...context.results].map(([id, result]) => [
        id,
        {
          ...result,
          rows: result.rows.map((row) => ({
            ...row,
            cells: row.cells.map((cell) => ({ ...cell, evidenceKeys: [], derivations: [{ rule: "r", version: "1", fields: [], evidenceKeys: cell.evidenceKeys }] })),
          })),
        },
      ]),
    ),
  };

  it("rests on them, prints none of its own, and searches each by its own words alone", () => {
    const source = sourceOf(`p1-0/${EFFECT}`, ruled)!;
    expect(source.printed).toEqual([]);
    expect(source.rests.map((p) => p.evidence.text)).toEqual([PASSAGE]);
    expect(source.sought.length).toBeGreaterThan(0);
    expect(soughtOf(source, source.rests[0]!)).toEqual([PASSAGE]);
  });

  it("rests a study's rebuilt estimate on the passages its cells' rules used", () => {
    const source = sourceOf("s0/ci95_upper/p1", ruled)!;
    expect(source.printed).toEqual([]);
    expect(source.rests.map((p) => p.evidence.text)).toEqual([PASSAGE]);
  });

  /** The context where each study's estimate is rebuilt from the cells `from` picks of its row: `own`, which prints the passage, and `second`, whose rule rests on it. */
  const rebuilt = (from: (own: { rowId: string; field: string }, second: { rowId: string; field: string }) => { rowId: string; field: string }[]) => {
    const results = new Map(
      [...context.results].map(([id, result]) => [
        id,
        {
          ...result,
          rows: result.rows.map((row) => {
            const own = row.cells.find((c) => c.field === EFFECT);
            if (!own) return row;
            const second = { ...own, field: "second", evidenceKeys: [], derivations: [{ rule: "r", version: "1", fields: [], evidenceKeys: own.evidenceKeys }] };
            return { ...row, cells: [...row.cells, second] };
          }),
        },
      ]),
    );
    const analysis = structuredClone(context.analysis!);
    for (const finding of analysis.findings)
      for (const row of finding.pooledEstimate?.rows ?? []) {
        const own = { rowId: row.rowId, field: EFFECT };
        row.from = from(own, { ...own, field: "second" });
      }
    return { ...context, analysis, results };
  };
  const estimate = (from: Parameters<typeof rebuilt>[0]) => sourceOf("s0/ci95_upper/p1", rebuilt(from))!;

  it("counts a passage once, though several cells rest on it", () => {
    const source = estimate((_, second) => [second, second]);
    expect(source.printed).toEqual([]);
    expect(source.rests.map((p) => p.evidence.text)).toEqual([PASSAGE]);
  });

  it("counts a passage once, though several cells print it", () => {
    expect(estimate((own) => [own, own]).printed.map((p) => p.evidence.text)).toEqual([PASSAGE]);
  });

  it("drops a rest the paper prints as it stands", () => {
    const source = estimate((own, second) => [own, second]);
    expect(source.printed.map((p) => p.evidence.text)).toEqual([PASSAGE]);
    expect(source.rests).toEqual([]);
  });
});
