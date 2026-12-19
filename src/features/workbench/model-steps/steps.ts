import type { AnalysisStep } from "@metacensus/library-api";
import type { Quote } from "../chat/seam";

/** A step as written: its call and parameters, `pool(method=random_effects)`. */
export const callOf = (step: AnalysisStep): string =>
  `${step.call}(${step.params.map((p) => `${p.name}=${p.value}`).join(", ")})`;

/** The sentence Ask to change puts in the composer; the member finishes it. */
export const askToChange = (step: AnalysisStep, position: number): string =>
  `I'd like to change step ${position}, ${callOf(step)}, so that `;

/** The element Explain this sends: the step as the canvas names it, and as it reads there. */
export const quoteOf = (step: AnalysisStep, position: number): Quote => ({
  element: `Agent's model, step ${position}`,
  text: callOf(step),
});

/** What View code shows: the call, one parameter to a line. */
export const codeOf = (step: AnalysisStep): string =>
  step.params.length === 0
    ? `${step.call}()`
    : `${step.call}(\n${step.params.map((p) => `  ${p.name}=${p.value}`).join(",\n")}\n)`;
