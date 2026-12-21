import { AnalysisMeasure_Kind, type AnalysisStep } from "@metacensus/library-api";
import type { SpecContent, SpecPatch } from "./model";

/** How the Workbench names each measure. */
export const MEASURES: Record<AnalysisMeasure_Kind, string> = {
  [AnalysisMeasure_Kind.Unspecified]: "Not set",
  [AnalysisMeasure_Kind.OddsRatio]: "Odds ratio",
  [AnalysisMeasure_Kind.RiskRatio]: "Risk ratio",
};

/** The value the stats library's `measure` parameter takes for each measure. */
export const MEASURE_PARAM: Record<AnalysisMeasure_Kind, string> = {
  [AnalysisMeasure_Kind.Unspecified]: "",
  [AnalysisMeasure_Kind.OddsRatio]: "odds_ratio",
  [AnalysisMeasure_Kind.RiskRatio]: "risk_ratio",
};

const KNOWN = Object.values(MEASURE_PARAM).filter(Boolean);

/** The measure a `measure` parameter's value names: Unspecified for none, or one the app does not know. */
export const measureOfParam = (param: string | undefined): AnalysisMeasure_Kind =>
  Object.values(AnalysisMeasure_Kind).find((kind) => MEASURE_PARAM[kind] === param) ?? AnalysisMeasure_Kind.Unspecified;

const isEffectSizes = (step: AnalysisStep) => step.call === "effect_sizes";
const measureOf = (step: AnalysisStep) => step.params.find((param) => param.name === "measure")?.value;

/** An `effect_sizes` step whose `measure` is not the selection's. */
export type Mismatch = {
  step: string;
  /** What the step names; undefined where it names no measure. */
  has: string | undefined;
  wants: string;
  /** Whether the app knows the measure the step names, so that setting the selection's measure to match is a way out. */
  known: boolean;
};

const mismatchOf = (step: AnalysisStep, measure: AnalysisMeasure_Kind): Mismatch | undefined => {
  if (!isEffectSizes(step)) return undefined;
  const has = measureOf(step);
  return has === MEASURE_PARAM[measure] ? undefined : { step: step.step, has, wants: MEASURE_PARAM[measure], known: has !== undefined && KNOWN.includes(has) };
};

/** The `effect_sizes` steps that name no measure, or one other than `measure`'s. */
export const mismatches = (plan: readonly AnalysisStep[], measure: AnalysisMeasure_Kind): Mismatch[] =>
  measure === AnalysisMeasure_Kind.Unspecified ? [] : plan.flatMap((step) => mismatchOf(step, measure) ?? []);

/** The plan with each `effect_sizes` step's measure set to `measure`'s, where the step names one of the two the library
 *  knows. A step that names no measure or another value is a member's or the agent's own edit: it stays as written, in `left`. */
export function retargeted(plan: readonly AnalysisStep[], measure: AnalysisMeasure_Kind) {
  const updated: string[] = [];
  const left: Mismatch[] = [];
  const next = plan.map((step) => {
    const apart = mismatchOf(step, measure);
    if (!apart) return step;
    if (!apart.known) {
      left.push(apart);
      return step;
    }
    updated.push(step.step);
    return { ...step, params: step.params.map((param) => (param.name === "measure" ? { ...param, value: MEASURE_PARAM[measure] } : param)) };
  });
  return { plan: next, updated, left };
}

const stepsText = (keys: string[]) => `${keys.length === 1 ? "step" : "steps"} ${keys.join(", ")}`;

/** What a change of measure writes over `content`, which is what the write before it left, and what it tells the member:
 *  the selection's new measure with the plan's `effect_sizes` steps following it, the old and new measure, the steps changed
 *  and the steps left as written. */
export function measureChange(content: SpecContent, measure: AnalysisMeasure_Kind) {
  const before = content.selection?.measure ?? AnalysisMeasure_Kind.Unspecified;
  const { plan, updated, left } = retargeted(content.plan, measure);
  const patch: SpecPatch = { selection: { measure }, ...(updated.length > 0 ? { plan } : {}) };
  const note = [
    `Measure changed from ${MEASURES[before]} to ${MEASURES[measure]}.`,
    updated.length > 0 && `The plan's ${stepsText(updated)} now ${updated.length === 1 ? "computes" : "compute"} ${MEASURES[measure]}.`,
    ...left.map((l) => `Step ${l.step} ${l.has === undefined ? "names no measure" : `names ${l.has}`}, so it was left as written.`),
    left.length > 0 && "See Agent's model.",
  ]
    .filter(Boolean)
    .join(" ");
  return { patch, note };
}
