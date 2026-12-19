import { AnalysisMeasure_Kind, type Analysis, type AnalysisSpec } from "@metacensus/library-api";
import { forestScale, type ForestEstimate, type ForestRow, type ForestScale } from "../result/ForestPlot";
import { MEASURES, estimateName, estimatesWord, findingsOf, moreLine, resolve, valuesOf, type Values } from "../result/model";
import { modelIn } from "../shelf/history";

/** One result as a column of the comparison. */
export type Side = {
  analysis: Analysis;
  /** Its place on the shelf, from 1. */
  number: number;
  revision: AnalysisSpec | undefined;
  /** Who ran it, by name. */
  member: string;
};

/** A column's figures: its title line, its headline, the studies it pooled and its row of the table. */
export type Column = {
  side: Side;
  title: string;
  measure: AnalysisMeasure_Kind;
  /** The pooled estimate as written, unless the studies are not poolable. */
  headline?: { estimate: string; lower: string; upper: string };
  pooled?: ForestEstimate;
  /** The studies it pooled, by paper. */
  studies: ReadonlyMap<string, ForestRow>;
  /** The estimate the headline and plot are of, named, and how many there are, where the result holds several. */
  headlineOf?: string;
  cells: Record<Cell, string>;
};

export type Cell = "estimate" | "interval" | "iSquared" | "k" | "model";

export const CELLS: readonly { key: Cell; header: string }[] = [
  { key: "estimate", header: "Estimate" },
  { key: "interval", header: "95% CI" },
  { key: "iSquared", header: "I²" },
  { key: "k", header: "k" },
  { key: "model", header: "Model" },
];

const number = (values: Values, ref: string) => Number(values.get(ref));

export function columnOf(side: Side, name: (paperId: string) => string): Column {
  const { analysis } = side;
  const values = valuesOf(analysis);
  const { pooled, heterogeneity, estimates } = findingsOf(analysis.findings, side.revision?.plan);
  const model = modelIn(side);
  const k = pooled ? String(pooled.rows.length) : undefined;
  const estimate = pooled ? { estimate: resolve(values, pooled.estimate), lower: resolve(values, pooled.ci95Lower), upper: resolve(values, pooled.ci95Upper) } : undefined;
  return {
    side,
    // With several estimates the model and k are each estimate's own, not the result's.
    title: [`Result ${side.number}`, estimates.length < 2 && model, estimates.length < 2 && k && `k = ${k}`, `rev ${analysis.specRevision}`, side.member]
      .filter(Boolean)
      .join(" · "),
    measure: pooled?.measure ?? side.revision?.selection?.measure ?? AnalysisMeasure_Kind.Unspecified,
    headline: estimate,
    headlineOf: pooled && estimates.length > 1 ? `${estimateName(side.revision?.plan, pooled)} · first of ${estimatesWord(estimates.length)}` : undefined,
    pooled: pooled ? { label: "Pooled", estimate: number(values, pooled.estimate), lower: number(values, pooled.ci95Lower), upper: number(values, pooled.ci95Upper) } : undefined,
    studies: new Map(
      (pooled?.rows ?? []).map((row) => [
        row.paperId,
        {
          key: row.paperId,
          label: name(row.paperId),
          estimate: number(values, row.estimate),
          lower: number(values, row.ci95Lower),
          upper: number(values, row.ci95Upper),
          weight: row.weight ? number(values, row.weight) : undefined,
        },
      ]),
    ),
    cells: {
      estimate: estimate ? [estimate.estimate, moreLine(estimates.length - 1)].filter(Boolean).join(" ") : "Not poolable",
      interval: estimate ? `${estimate.lower} to ${estimate.upper}` : "—",
      iSquared: heterogeneity && estimates.length < 2 ? `${resolve(values, heterogeneity.iSquared)}%` : "—",
      k: estimates.length < 2 ? (k ?? "—") : "—",
      model: estimates.length > 1 ? estimatesWord(estimates.length) : (model ?? "—"),
    },
  };
}

const scaleOver = (columns: readonly Column[], measure: AnalysisMeasure_Kind): ForestScale => {
  const { log, none } = MEASURES[measure];
  const rows = columns.flatMap((c) => [...c.studies.values(), ...(c.pooled ? [{ key: "pooled", ...c.pooled }] : [])]);
  return forestScale(rows, undefined, log ? "log" : "linear", none);
};

/** What the columns' plots share: one row order, every study any column pooled
 *  in the order first met, and one scale over every interval while their
 *  measures agree; where they differ, each column keeps a scale of its own. */
export function shared(columns: readonly Column[]): { order: string[]; mixed: boolean; scale: (column: Column) => ForestScale } {
  const order = [...new Set(columns.flatMap((c) => [...c.studies.keys()]))];
  const measures = new Set(columns.map((c) => c.measure));
  const mixed = measures.size > 1;
  const one = scaleOver(columns, columns[0]?.measure ?? AnalysisMeasure_Kind.OddsRatio);
  return { order, mixed, scale: (column) => (mixed ? scaleOver([column], column.measure) : one) };
}

/** A column's plot rows in the shared order, a study it did not pool left out. */
export const rowsIn = (column: Column, order: readonly string[], name: (paperId: string) => string): ForestRow[] =>
  order.map((key) => column.studies.get(key) ?? { key, label: name(key), leftOut: true });

/** Whether a cell differs from the first column's. */
export const changed = (columns: readonly Column[], column: Column, cell: Cell) => column.cells[cell] !== columns[0]?.cells[cell];
