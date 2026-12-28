import { sentenceOf, type SentencePiece } from "@metacensus/library-ui";
import type { AnalysisCall, AnalysisStep } from "@metacensus/library-api";
import type { Quote } from "../chat/seam";

/** A parameter as written, `method=random_effects`. */
export const paramOf = (p: AnalysisStep["params"][number]): string => `${p.name}=${p.value}`;

/** A step as written: its call and parameters, `pool(method=random_effects)`. */
export const callOf = (step: AnalysisStep): string => `${step.call}(${step.params.map(paramOf).join(", ")})`;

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

type Param = AnalysisStep["params"][number];

/** The parameter of `step` a piece of its own sentence says: the one a filled value names, or the one whose value is the step a chip refers to. */
export const paramOfPiece = (step: AnalysisStep, piece: SentencePiece): string | undefined =>
  piece.kind === "value" ? (piece.step === step.step ? piece.param : undefined) : piece.kind === "step" ? step.params.find((p) => p.value === piece.step)?.name : undefined;

/** What a sentence's pieces say of the parameter `name`, which is what the registry's words put in prose for it: its own pieces, and any filled values of other parameters that follow them directly, which its choice's words hold. */
const saidOf = (pieces: readonly SentencePiece[], step: AnalysisStep, name: string): string | undefined => {
  const at = pieces.flatMap((piece, i) => (paramOfPiece(step, piece) === name ? [i] : []));
  if (at.length === 0) return undefined;
  let end = at.at(-1)!;
  for (let next = pieces[end + 1]; next?.kind === "value" && next.step === step.step; next = pieces[end + 1]) end++;
  return pieces
    .slice(at[0], end + 1)
    .map((piece) => (piece.kind === "step" ? `step ${piece.position}` : piece.text))
    .join("");
};

/** What the agent changed in a parameter, in the registry's words, and as `name=value` where they say nothing of it. */
const changeText = (plan: readonly AnalysisStep[], step: AnalysisStep, calls: readonly AnalysisCall[], p: Param): string => saidOf(sentenceOf(plan, step, calls), step, p.name) ?? paramOf(p);

const reasonOf = (step: AnalysisStep): string[] => (step.why ? [`The agent's reason: ${step.why}`] : []);

/** A parameter the agent changed, with the agent's reason for it where its proposal gave one. */
export type Changed = { param: Param; why?: string };

/** The tooltip of a parameter the agent changed: what it changed, then its reason, or the step's where it has none of its own. */
export const paramNote = (plan: readonly AnalysisStep[], step: AnalysisStep, calls: readonly AnalysisCall[], { param, why }: Changed): string =>
  [`Changed by the agent: ${changeText(plan, step, calls, param)}.`, ...(why ? [`The agent's reason: ${why}`] : reasonOf(step))].join(" ");

/** The tooltip of a step: what the agent changed in it, where it set it, then the reason for each parameter and for the step; none for a step with neither. */
export const stepNote = (plan: readonly AnalysisStep[], step: AnalysisStep, calls: readonly AnalysisCall[], changed: readonly Changed[] | undefined): string | undefined => {
  const lines = [
    ...(changed ? [changed.length > 0 ? `Changed by the agent: ${changed.map(({ param }) => changeText(plan, step, calls, param)).join("; ")}.` : "Set by the agent."] : []),
    ...(changed ?? []).flatMap(({ param, why }) => (why ? [`The agent's reason for ${changeText(plan, step, calls, param)}: ${why}`] : [])),
    ...reasonOf(step),
  ];
  return lines.length > 0 ? lines.join(" ") : undefined;
};
