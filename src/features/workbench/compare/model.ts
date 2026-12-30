import { AnalysisMeasure_Kind, type Analysis, type AnalysisSpec } from "@metacensus/library-api";
import { forestDomain, type ForestRow } from "@metacensus/library-ui";
import { estimateName, estimatesWord, findingsOf, moreLine, plotOf, plotOrder, resolve, valuesOf, type Values } from "../result/model";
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
  pooled?: ForestRow;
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
  // With several estimates the model, k and I² are each estimate's own, not the result's.
  const several = estimates.length > 1;
  const model = several ? undefined : modelIn(side);
  const k = pooled && !several ? String(pooled.rows.length) : undefined;
  const estimate = pooled ? { estimate: resolve(values, pooled.estimate), lower: resolve(values, pooled.ci95Lower), upper: resolve(values, pooled.ci95Upper) } : undefined;
  return {
    side,
    title: [`Result ${side.number}`, model, k && `k = ${k}`, `rev ${analysis.specRevision}`, side.member]
      .filter(Boolean)
      .join(" · "),
    measure: pooled?.measure ?? side.revision?.selection?.measure ?? AnalysisMeasure_Kind.Unspecified,
    headline: estimate,
    headlineOf: pooled && several ? `${estimateName(side.revision?.plan, pooled)} · first of ${estimatesWord(estimates.length)}` : undefined,
    pooled: pooled ? { key: "pooled", label: "Pooled", estimate: number(values, pooled.estimate), low: number(values, pooled.ci95Lower), high: number(values, pooled.ci95Upper) } : undefined,
    studies: new Map(
      (pooled?.rows ?? []).map((row) => [
        row.paperId,
        {
          key: row.paperId,
          label: name(row.paperId),
          estimate: number(values, row.estimate),
          low: number(values, row.ci95Lower),
          high: number(values, row.ci95Upper),
          weight: row.weight ? number(values, row.weight) : undefined,
        },
      ]),
    ),
    cells: {
      estimate: estimate ? [estimate.estimate, moreLine(estimates.length - 1)].filter(Boolean).join(" ") : "Not poolable",
      interval: estimate ? `${estimate.lower} to ${estimate.upper}` : "—",
      iSquared: heterogeneity && !several ? `${resolve(values, heterogeneity.iSquared)}%` : "—",
      k: k ?? "—",
      model: several ? estimatesWord(estimates.length) : (model ?? "—"),
    },
  };
}

/** What a forest plot is given for a column: its scale, its line of no effect and its domain. */
export type Plot = ReturnType<typeof plotOf> & { domain: readonly [number, number] };

const plotOver = (columns: readonly Column[], measure: AnalysisMeasure_Kind): Plot => {
  const plot = plotOf(measure);
  const sets = columns.map((c) => [...c.studies.values(), ...(c.pooled ? [c.pooled] : [])]);
  return { ...plot, domain: forestDomain(plot, ...sets) };
};

/** What the columns' plots share: one row order, every study any column pooled
 *  in the order first met, and one domain over every interval while their
 *  measures agree; where they differ, each column keeps a domain of its own. */
export function shared(columns: readonly Column[]): { order: string[]; mixed: boolean; plot: (column: Column) => Plot } {
  const order = [...new Set(columns.flatMap((c) => [...c.studies.keys()]))];
  const measures = new Set(columns.map((c) => c.measure));
  const mixed = measures.size > 1;
  const one = plotOver(columns, columns[0]?.measure ?? AnalysisMeasure_Kind.OddsRatio);
  return { order, mixed, plot: (column) => (mixed ? plotOver([column], column.measure) : one) };
}

/** A column's plot rows in the shared order, a study it did not pool named for its empty row. */
export const orderIn = (column: Column, order: readonly string[], name: (paperId: string) => string) => plotOrder(order, (key) => column.studies.has(key), name);

/** Whether a cell differs from the first column's. */
export const changed = (columns: readonly Column[], column: Column, cell: Cell) => column.cells[cell] !== columns[0]?.cells[cell];
