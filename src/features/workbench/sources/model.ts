import { type Analysis, type AnalysisPooledEstimate, type AnalysisSpec, type ResultEvidence, type Result, type Run } from "@metacensus/library-api";
import { cellEvidenceKeys } from "@/lib/cellEvidence";
import { placeOf } from "@/lib/evidencePlace";
import type { Names, Quote } from "../chat/seam";
import { counted, runFieldName, type RunTerms } from "@metacensus/library-ui";
import { MEASURES, findingsOf, resolve, valuesOf } from "../result/model";
import { fieldIn, printedCell } from "../studies/model";

/** A place a paper prints a value: the evidence a result's cell rests on. */
export type Printed = { paperId: string; evidence: ResultEvidence };

/** Where a sourced value comes from: what it is, whose it is, how it reads,
 *  how it was obtained, and each place a paper prints what it rests on. */
export type Source = {
  /** What the value measures: "Odds ratio", "estimate". */
  label: string;
  /** The study it belongs to; none for a pooled value. */
  paperId?: string;
  value: string;
  how: string;
  /** Empty for a value no paper prints, one the runner computed from the studies. */
  printed: Printed[];
  /** What a rule used to make the value, beyond what the paper prints as it stands: the value is not searched for there. */
  rests: Printed[];
  /** The values its passage prints, as the paper prints them, which focus mode searches for after the passage's words. */
  sought: string[];
  /** What names the value in the analysis: its analysis, step and receipt ref, or its run's cell. */
  names?: Names;
};

/** What a reference resolves against: the analysis in view, and the run's frame and results by paper. */
export type SourceContext = {
  analysis?: Analysis;
  run?: Run;
  results: ReadonlyMap<string, Result>;
  /** The run's terms, in a member's words. */
  terms: RunTerms;
};

/** What a section's sourced values are read against. */
export type SourceReads = {
  topicId: string;
  /** The run the values were read from, and the schema version its rows are of. */
  runId: string | undefined;
  schemaVersion: string | undefined;
  analysis?: Analysis;
  /** The papers whose results the values rest on; every paper of the run when unset. */
  paperIds?: readonly string[];
};

/** A result's reads: the run and schema version of the revision it ran from,
 *  which may not be the spec in view's, and the papers of its pooled studies. */
export const sourceReads = (topicId: string, analysis: Analysis | undefined, revision: AnalysisSpec | undefined): SourceReads => ({
  topicId,
  runId: revision?.selection?.runId,
  schemaVersion: revision?.selection?.schemaVersion,
  analysis,
  paperIds: [...new Set((analysis ? findingsOf(analysis.findings).estimates : []).flatMap((e) => e.pooled.rows.map((row) => row.paperId)))],
});

const interval = (values: ReturnType<typeof valuesOf>, estimate: string, lower: string, upper: string) =>
  `${resolve(values, estimate)} (95% CI ${resolve(values, lower)} to ${resolve(values, upper)})`;

/** A value of the analysis's receipt, by what the findings say of its reference. */
function recorded(analysis: Analysis, reference: string, context: SourceContext): Source | undefined {
  const values = valuesOf(analysis);
  if (!values.has(reference)) return undefined;
  const owns = (p: AnalysisPooledEstimate) =>
    [p.estimate, p.ci95Lower, p.ci95Upper].includes(reference) || p.rows.some((r) => [r.estimate, r.ci95Lower, r.ci95Upper, r.weight].includes(reference));
  // A value belongs to the step its reference begins with: a study's to the effect sizes, the estimate and its weights to the pool.
  const [step = ""] = reference.split("/");
  const names = { analysisId: analysis.id, step, ref: reference };
  const { estimates } = findingsOf(analysis.findings);
  const pooled = estimates.find((e) => owns(e.pooled))?.pooled ?? estimates[0]?.pooled;
  if (pooled) {
    const measure = MEASURES[pooled.measure].name;
    if ([pooled.estimate, pooled.ci95Lower, pooled.ci95Upper].includes(reference))
      return {
        label: `Pooled ${measure.toLowerCase()}`,
        value: interval(values, pooled.estimate, pooled.ci95Lower, pooled.ci95Upper),
        how: `Pooled by step ${step} from ${counted(pooled.rows.length, "study", "studies")}`,
        printed: [],
        rests: [],
        sought: [],
        names,
      };
    const row = pooled.rows.find((r) => [r.estimate, r.ci95Lower, r.ci95Upper, r.weight].includes(reference));
    if (row && reference === row.weight)
      return { label: "Weight", paperId: row.paperId, value: resolve(values, reference), how: `Weighed by step ${step}`, printed: [], rests: [], sought: [], names };
    if (row) {
      const result = context.results.get(row.paperId);
      // Until the paper's result is read, where its cells are printed is not known.
      if (row.from.length > 0 && !result) return undefined;
      const printed = distinct(row.from.flatMap((cell) => cellEvidence(result, cell.rowId, cell.field)));
      const fields = [...new Set(row.from.map((cell) => runFieldName(rowOf(result, cell.rowId)?.entity ?? "", cell.field)))];
      return {
        label: measure,
        paperId: row.paperId,
        value: interval(values, row.estimate, row.ci95Lower, row.ci95Upper),
        how: `Rebuilt by step ${step}${fields.length ? ` from the row's ${fields.join(", ")}` : ""}`,
        printed,
        rests: distinct(
          row.from.flatMap((cell) => cellRests(result, cell.rowId, cell.field)),
          new Set(printed.map((p) => p.evidence.key)),
        ),
        sought: row.from.map((cell) => printedCell(cellOf(result, cell.rowId, cell.field), context.terms)).filter(Boolean),
        names,
      };
    }
  }
  const [, name = reference] = reference.split("/");
  return { label: name.replaceAll("_", " "), value: resolve(values, reference), how: `Recorded by step ${step}`, printed: [], rests: [], sought: [], names };
}

const rowOf = (result: Result | undefined, rowId: string) => result?.rows.find((r) => r.key === rowId);

const cellOf = (result: Result | undefined, rowId: string, field: string) => rowOf(result, rowId)?.cells.find((c) => c.field === field);

function cellEvidence(result: Result | undefined, rowId: string, field: string): Printed[] {
  const cell = cellOf(result, rowId, field);
  return evidenceOf(result, cell?.evidenceKeys ?? []);
}

/** The passages a cell's rules used that its own evidence does not already hold. */
function cellRests(result: Result | undefined, rowId: string, field: string): Printed[] {
  const cell = cellOf(result, rowId, field);
  const own = new Set(cell?.evidenceKeys);
  return evidenceOf(result, cell ? cellEvidenceKeys(cell).filter((key) => !own.has(key)) : []);
}

/** Each passage once by its evidence key, and none whose key is in `seen`. */
const distinct = (passages: Printed[], seen = new Set<string>()): Printed[] => passages.filter((p) => !seen.has(p.evidence.key) && seen.add(p.evidence.key));

const evidenceOf = (result: Result | undefined, keys: readonly string[]): Printed[] =>
  keys.flatMap((key) => {
    const evidence = result?.evidence.find((e) => e.key === key);
    return evidence ? [{ paperId: result!.paperId, evidence }] : [];
  });

/** A cell of a run's row, as `${rowId}/${field}` names it. */
function cellSource(reference: string, { run, results, terms }: SourceContext): Source | undefined {
  const at = reference.lastIndexOf("/");
  if (at < 0) return undefined;
  const [rowId, field] = [reference.slice(0, at), reference.slice(at + 1)];
  const result = [...results.values()].find((r) => rowOf(r, rowId));
  const cell = cellOf(result, rowId, field);
  if (!result || !cell) return undefined;
  const value = printedCell(cell, terms);
  const found = fieldIn(run, field, result.schemaVersion);
  return {
    label: runFieldName(rowOf(result, rowId)?.entity ?? "", field),
    paperId: result.paperId,
    value,
    how: (found && terms.mode(found)) || "As the run recorded it",
    printed: cellEvidence(result, rowId, field),
    rests: cellRests(result, rowId, field),
    sought: [value],
    names: { cell: { rowId, field } },
  };
}

/** The source of the value `reference` names: a value of the analysis's
 *  receipt, else a cell of the run's rows; none until what names it is read. */
export const sourceOf = (reference: string, context: SourceContext): Source | undefined =>
  (context.analysis && recorded(context.analysis, reference, context)) ?? cellSource(reference, context);

/** Where in its paper a place is, as the paper numbers it: "Table 2, row 1", or a quote's section. */
export const whereOf = (evidence: ResultEvidence): string => placeOf(evidence) || "The paper's text";

/** The element Explain this sends: the value as the canvas names it, and as it reads there. */
export const quoteOf = (source: Source, name: (paperId: string) => string): Quote => ({
  element: source.paperId ? `${name(source.paperId)}, ${source.label}` : source.label,
  text: source.value,
  names: source.names,
});

/** What focus mode searches its PDF for, best first: the passage's words, then, unless the value only rests on it, each value as the paper prints it. */
export const soughtOf = (source: Source, printed: Printed) =>
  (source.rests.some((rest) => rest.evidence.key === printed.evidence.key) ? [printed.evidence.text] : [printed.evidence.text, ...source.sought]).filter(Boolean);
