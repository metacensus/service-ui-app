import { Prop_Type, type Methodology, type MethodologyOption, type PropGuideline, type PropSigned, type Question } from "@metacensus/library-api";
import type { Prop } from "../../../../types/Prop";
import { stateOf } from "./evidenceQuestion";
import { gradeOptions } from "./review";

/** A guideline statement as its proposer drafts it. */
export type GuidelineDraft = PropGuideline & { text: string };

/** What a statement without a guideline reads as: no level, no questions. */
export const noGuideline: PropGuideline = {
  level: "",
  strength: "",
  evidence: [],
  reason: "",
  publishedLevel: "",
};

export const blankGuideline: GuidelineDraft = { ...noGuideline, text: "" };

/** The questions a statement may rest on: those whose every holder has submitted. */
export const answeredQuestions = (questions: readonly Question[]) => questions.filter((q) => stateOf(q) === "answered");

const valued = (options: readonly MethodologyOption[]) => options.filter((o) => !o.notApplicable);

/** The levels and strengths a methodology offers; no strengths where it has no strength scale. */
export const scalesOf = (methodology: Methodology) => ({
  levels: valued(gradeOptions(methodology)),
  strengths: valued(
    methodology.scales.find((scale) => scale.scaleId === methodology.strengthScaleId)?.options ?? [],
  ),
});

export type Scales = ReturnType<typeof scalesOf>;

export const noScales: Scales = { levels: [], strengths: [] };

/** Whether the level differs from a published one, and so takes a reason. */
export const needsGuidelineReason = ({ level, publishedLevel }: Pick<PropGuideline, "level" | "publishedLevel">) =>
  publishedLevel !== "" && publishedLevel !== level;

const offers = (options: readonly MethodologyOption[], value: string) => options.some((o) => o.value === value);

/** What the draft lacks, by field, as CreateProp refuses it. */
export function guidelineErrors(draft: GuidelineDraft, { levels, strengths }: Scales) {
  const errors: Partial<Record<keyof GuidelineDraft, string>> = {};
  if (!draft.text.trim()) errors.text = "Write the statement.";
  if (draft.evidence.length === 0) errors.evidence = "Choose the questions it rests on.";
  if (!offers(levels, draft.level)) errors.level = "Choose its level of evidence.";
  if (strengths.length > 0 && !offers(strengths, draft.strength)) errors.strength = "Choose its strength.";
  if (draft.publishedLevel && !offers(levels, draft.publishedLevel)) errors.publishedLevel = "Choose a level the scale holds.";
  if (needsGuidelineReason(draft) && !draft.reason.trim())
    errors.reason = "Say why its level differs from the published one.";
  return errors;
}

/** The CreateProp request for a draft. */
export const guidelineRequest = (topicId: string, { text, ...guideline }: GuidelineDraft) => ({
  topicId,
  content: {
    topicId,
    type: Prop_Type.GuidelineStatement,
    description: text,
    guideline: {
      ...guideline,
      reason: needsGuidelineReason(guideline) ? guideline.reason : "",
    },
  },
});

/** A topic's standing guideline statements, newest first. */
export const guidelinesOf = (props: readonly PropSigned[]) =>
  props
    .filter((prop): prop is Prop => prop.content?.type === Prop_Type.GuidelineStatement && !prop.removal)
    .sort((a, b) => new Date(b.recorded ?? 0).getTime() - new Date(a.recorded ?? 0).getTime());

/** An option's label, or the value itself where the scale no longer holds it. */
export const labelOf = (options: readonly MethodologyOption[], value: string) =>
  options.find((o) => o.value === value)?.label ?? value;
