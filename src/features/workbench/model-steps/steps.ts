import { stepParamsChanged } from "@metacensus/library-ui";
import type { AnalysisStep } from "@metacensus/library-api";
import type { Quote } from "../chat/seam";
import { sentenceOf, type Part } from "./sentences";

/** A parameter as written, `method=random_effects`. */
export const paramOf = (p: AnalysisStep["params"][number]): string => `${p.name}=${p.value}`;

/** A step as written: its call and parameters, `pool(method=random_effects)`. */
export const callOf = (step: AnalysisStep): string => `${step.call}(${step.params.map(paramOf).join(", ")})`;

/** The parameters of `step` the agent changed, where `before` is the step as the revision before its last change held it. */
export const changedParams = (before: AnalysisStep | undefined, step: AnalysisStep): AnalysisStep["params"] => {
  const names = new Set(stepParamsChanged(before, step));
  return step.params.filter((p) => names.has(p.name));
};

/** The sentence Ask to change puts in the composer; the member finishes it. */
export const askToChange = (step: AnalysisStep, position: number): string =>
  `I'd like to change step ${position}, ${callOf(step)}, so that `;

/** The element Explain this sends: the step as the canvas names it, and as it reads there. */
export const quoteOf = (step: AnalysisStep, position: number): Quote => ({
  element: `Agent's model, step ${position}`,
  text: callOf(step),
});

/** The whole plan as written, one step to a line: `s1 = pool(method=random_effects)`. */
export const planCode = (plan: readonly AnalysisStep[]): string => plan.map((step) => `${step.step} = ${callOf(step)}`).join("\n");

/** What a sentence's parts say of the parameter `name`, which is what a step's template puts in prose for it. */
const saidOf = (parts: readonly Part[] | undefined, name: string): string | undefined => {
  const said = (parts ?? []).filter((p) => p.of === name).map((p) => ("text" in p ? p.text : "code" in p ? p.code : `step ${p.ref}`));
  return said.length > 0 ? said.join("") : undefined;
};

/** What the agent changed in a parameter, in the step template's words, and as `name=value` where the template has none. */
const changeText = (plan: readonly AnalysisStep[], step: AnalysisStep, p: AnalysisStep["params"][number]): string => saidOf(sentenceOf(plan, step), p.name) ?? paramOf(p);

const reasonOf = (step: AnalysisStep): string[] => (step.why ? [`The agent's reason: ${step.why}`] : []);

/** The tooltip of a parameter the agent changed: what it changed, then the step's reason. */
export const paramNote = (plan: readonly AnalysisStep[], step: AnalysisStep, p: AnalysisStep["params"][number]): string =>
  [`Changed by the agent: ${changeText(plan, step, p)}.`, ...reasonOf(step)].join(" ");

/** The tooltip of a step: what the agent changed in it, where it set it, then its reason; none for a step with neither. */
export const stepNote = (plan: readonly AnalysisStep[], step: AnalysisStep, changed: AnalysisStep["params"] | undefined): string | undefined => {
  const lines = [...(changed ? [changed.length > 0 ? `Changed by the agent: ${changed.map((p) => changeText(plan, step, p)).join("; ")}.` : "Set by the agent."] : []), ...reasonOf(step)];
  return lines.length > 0 ? lines.join(" ") : undefined;
};
