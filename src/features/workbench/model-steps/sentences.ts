import { AnalysisMeasure_Kind, type AnalysisStep } from "@metacensus/library-api";
import { MEASURES, measureOfParam } from "../spec/measure";

/** A piece of a step's sentence: words, a value in code, or a chip naming an earlier step by its position. */
export type Part = { text: string } | { code: string } | { ref: number };

const text = (t: string): Part => ({ text: t });
const code = (c: string): Part => ({ code: c });

const valueOf = (step: AnalysisStep, name: string) => step.params.find((p) => p.name === name)?.value;

/** The step `step`'s parameter `name` refers to, where the parameter's name is the call it refers to and its value is the key
 *  of an earlier step of that call, as `poolOf` in `result/model.ts` reads one. */
const referent = (plan: readonly AnalysisStep[], at: number, name: string): { step: AnalysisStep; position: number } | undefined => {
  const value = valueOf(plan[at]!, name);
  const index = plan.findIndex((s) => s.step === value);
  return value !== undefined && index >= 0 && index < at && plan[index]!.call === name ? { step: plan[index]!, position: index + 1 } : undefined;
};

/** A reference parameter as a part: the chip where it refers to an earlier step of its call, else its raw value in code. */
const refPart = (plan: readonly AnalysisStep[], at: number, name: string): Part => {
  const to = referent(plan, at, name);
  return to ? { ref: to.position } : code(valueOf(plan[at]!, name)!);
};

/** The word for the measure an `effect_sizes` step computes, lower-cased; undefined for none or one the app does not know. */
const measureWord = (step: AnalysisStep | undefined) => {
  const kind = measureOfParam(step && valueOf(step, "measure"));
  return kind === AnalysisMeasure_Kind.Unspecified ? undefined : MEASURES[kind].toLowerCase();
};

/** The measure along `effect_sizes`: the step its parameter refers to, and that step's measure. */
const effectMeasure = (plan: readonly AnalysisStep[], at: number) => {
  const to = referent(plan, at, "effect_sizes");
  return (to && measureWord(to.step)) ?? "estimate";
};

/** The measure along `pool` then `effect_sizes`. */
const poolMeasure = (plan: readonly AnalysisStep[], at: number) => {
  const pool = referent(plan, at, "pool");
  return pool ? effectMeasure(plan, pool.position - 1) : "estimate";
};

/** What each `not_poolable` reason leaves the study without, by the library's `REASONS`. */
const LACKS: Record<string, string> = {
  fewer_than_two_studies: "a second study",
  mixed_adjustment: "estimates adjusted the same way as the rest",
  overlap_unresolved: "a choice of which of two overlapping papers to keep",
  unmapped_variants: "each variant mapped to a known one",
  declined: "the agent's agreement to include it",
};

const ESTIMATORS: Record<string, string> = {
  reml: "restricted maximum likelihood",
  dersimonian_laird: "the DerSimonian-Laird method",
};

type Template = (plan: readonly AnalysisStep[], at: number) => Part[] | undefined;

/** One sentence per call, from the step and its plan, `undefined` where a parameter is missing or outside what the library takes.
 *
 *  The call names, the lacks and the estimator words are engine strings this table holds, a recorded exception to the rule that
 *  no code names an engine string. It goes, whole, when contract need E lands. */
const TEMPLATES: Record<string, Template> = {
  effect_sizes: (plan, at) => {
    const step = plan[at]!;
    const input = valueOf(step, "input");
    const measure = measureWord(step);
    if (input === undefined || measure === undefined) return undefined;
    return [text(`Works out the ${measure} of each study in `), code(input), text(".")];
  },
  not_poolable: (plan, at) => {
    const step = plan[at]!;
    const reason = valueOf(step, "reason");
    if (valueOf(step, "effect_sizes") === undefined || reason === undefined || !(reason in LACKS)) return undefined;
    const row = valueOf(step, "row");
    return [
      text("Sets aside "),
      ...(row ? [text("row "), code(row)] : [text("every study")]),
      text(" of "),
      refPart(plan, at, "effect_sizes"),
      text(`, because its ${effectMeasure(plan, at)} can't be computed without ${LACKS[reason]}.`),
    ];
  },
  pool: (plan, at) => {
    const step = plan[at]!;
    if (valueOf(step, "effect_sizes") === undefined) return undefined;
    const method = valueOf(step, "method") ?? "random_effects";
    const tau = valueOf(step, "tau_squared") ?? "reml";
    if (!(tau in ESTIMATORS) || (method !== "fixed_effect" && method !== "random_effects")) return undefined;
    const assumption =
      method === "fixed_effect"
        ? "treating them as sharing one true effect"
        : `letting each study have its own true effect, with the variation between studies estimated by ${ESTIMATORS[tau]}`;
    return [text("Pools the studies of "), refPart(plan, at, "effect_sizes"), text(` into one estimate, ${assumption}.`)];
  },
  heterogeneity: (plan, at) =>
    valueOf(plan[at]!, "pool") === undefined
      ? undefined
      : [text("Measures how far the studies spread around the pooled estimate of "), refPart(plan, at, "pool"), text(".")],
  forest_plot: (plan, at) => {
    const file = valueOf(plan[at]!, "file");
    if (valueOf(plan[at]!, "pool") === undefined || file === undefined) return undefined;
    return [
      text(`Draws each study's ${poolMeasure(plan, at)} and the pooled estimate of `),
      refPart(plan, at, "pool"),
      text(", and saves the plot as "),
      code(file),
      text("."),
    ];
  },
};

/** The sentence a step reads as, or `undefined` where it has no template or its parameters do not fit one; the step then reads as its call. */
export const sentenceOf = (plan: readonly AnalysisStep[], step: AnalysisStep): Part[] | undefined => {
  const at = plan.findIndex((s) => s.step === step.step);
  return at < 0 ? undefined : TEMPLATES[step.call]?.(plan, at);
};

/** A sentence as plain text, a chip as "step N". */
export const plainOf = (parts: readonly Part[]): string =>
  parts.map((p) => ("text" in p ? p.text : "code" in p ? p.code : `step ${p.ref}`)).join("");
