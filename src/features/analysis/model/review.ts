import {
  MethodologyCriterion_Reason,
  MethodologyGroup_Scope,
  type Answer,
  type Grade,
  type Methodology,
  type MethodologyCriterion,
  type MethodologyGroup,
  type MethodologyOption,
  type ProtocolElement,
  type Question,
} from "@metacensus/library-api";
import type { ExtractionValue } from "@/features/extraction";

/** The question as its walk reads it: its text, its papers in order, and the
 *  methodology its criteria come from. */
export type WalkQuestion = Pick<Question, "id" | "text" | "paperIds" | "methodologyId">;

/** The protocol's elements a question reads, and one paper's values for
 *  them with the passages each was read from. */
export type QuestionData = {
  elements: ProtocolElement[];
  values: ExtractionValue[];
};

/** One criterion as the walk asks it: under its group, on its scale's options. */
export type Asked = {
  group: MethodologyGroup;
  criterion: MethodologyCriterion;
  options: MethodologyOption[];
};

const optionsOf = (methodology: Methodology, scaleId: string) =>
  methodology.scales.find((scale) => scale.scaleId === scaleId)?.options ?? [];

/** A scope's criteria, in the methodology's order of groups and criteria. */
const askedIn = (methodology: Methodology, scope: MethodologyGroup_Scope): Asked[] =>
  methodology.groups
    .filter((group) => group.scope === scope)
    .flatMap((group) =>
      group.criteria.map((criterion) => ({ group, criterion, options: optionsOf(methodology, criterion.scaleId) })),
    );

/** The criteria a member answers for each paper. */
export const paperCriteria = (methodology: Methodology) => askedIn(methodology, MethodologyGroup_Scope.Paper);

/** The criteria a member answers once for the question, across its papers. */
export const questionCriteria = (methodology: Methodology) => askedIn(methodology, MethodologyGroup_Scope.Question);

/** The grades an overall answer takes: the options of the methodology's grade scale. */
export const gradeOptions = (methodology: Methodology) =>
  methodology.grade ? optionsOf(methodology, methodology.grade.scaleId) : [];

/** The paper id of an answer to a `Question` group's criterion. */
export const ACROSS = "";

/** The caller's answer to one criterion, as the walk holds it. */
export type Draft = Pick<Answer, "value" | "reason" | "anchors">;

const blank: Draft = { value: "", reason: "", anchors: [] };

/** The member's answers while walking: per paper (`ACROSS` for the question's
 *  own criteria), per criterion. */
export type Choices = Record<string, Record<string, Draft>>;

/** Only the caller's answers reach the walk: peers' stay hidden while they hold the question unsubmitted. */
export const choicesOf = (answers: readonly Answer[], userId: string): Choices => {
  const choices: Choices = {};
  for (const { paperId, criterionId, value, reason, anchors, userId: answerer } of answers)
    if (answerer === userId) (choices[paperId] ??= {})[criterionId] = { value, reason, anchors };
  return choices;
};

export const gradeFor = (grades: readonly Grade[], userId: string): Grade | null =>
  grades.find((grade) => grade.userId === userId) ?? null;

export const draftOf = (choices: Choices, paperId: string, criterionId: string): Draft =>
  choices[paperId]?.[criterionId] ?? blank;

export const choose = (
  choices: Choices,
  paperId: string,
  criterionId: string,
  change: Partial<Draft>,
): Choices => ({
  ...choices,
  [paperId]: { ...choices[paperId], [criterionId]: { ...draftOf(choices, paperId, criterionId), ...change } },
});

/** The walk's answers: the server's, with the caller's changes not yet settled over them. */
export const over = (server: Choices, changes: Choices): Choices => {
  const choices = { ...server };
  for (const [paperId, drafts] of Object.entries(changes)) choices[paperId] = { ...server[paperId], ...drafts };
  return choices;
};

/** Drops a change once its save settles, saved or refused, so the server's
 *  answer shows; a change made again since stays. */
export const settle = (changes: Choices, paperId: string, criterionId: string, sent: Pick<Draft, "value" | "reason">) => {
  const change = changes[paperId]?.[criterionId];
  if (!change || change.value !== sent.value || change.reason !== sent.reason) return changes;
  const { [criterionId]: _settled, ...rest } = changes[paperId]!;
  return { ...changes, [paperId]: rest };
};

export const asksReason = (criterion: MethodologyCriterion) =>
  criterion.reason === MethodologyCriterion_Reason.Optional ||
  criterion.reason === MethodologyCriterion_Reason.Required;

/** Whether a submission needs the answer's reason: the criterion requires one,
 *  and the answer has a value or is required; a submission always carries the grade. */
export const needsReason = (criterion: MethodologyCriterion, required: boolean, value: string) =>
  criterion.reason === MethodologyCriterion_Reason.Required && (required || value !== "");

/** What a submission refuses: a required criterion left blank, or a reason it needs left empty. */
export const lacking = (criterion: MethodologyCriterion, { value, reason }: Pick<Draft, "value" | "reason">) =>
  (criterion.required && value === "") || (needsReason(criterion, criterion.required, value) && reason === "");

const lacks = ({ criterion }: Asked, choices: Choices, paperId: string) =>
  lacking(criterion, draftOf(choices, paperId, criterion.criterionId));

/** Still to be worked: blank, or lacking what a submission needs. */
const open = (asked: Asked, choices: Choices, paperId: string) =>
  draftOf(choices, paperId, asked.criterion.criterionId).value === "" || lacks(asked, choices, paperId);

/** Nothing on the paper lacks what a submission needs. */
export const paperDone = (criteria: readonly Asked[], choices: Choices, paperId: string) =>
  !criteria.some((asked) => lacks(asked, choices, paperId));

/** One answer as the overall step's table shows it: the chosen option's label,
 *  or `undefined` while the criterion has none; `open` while it still lacks
 *  something a submission needs. */
export const answerCell = (asked: Asked, choices: Choices, paperId: string) => {
  const { value } = draftOf(choices, paperId, asked.criterion.criterionId);
  return {
    label: value === "" ? undefined : (asked.options.find((option) => option.value === value)?.label ?? value),
    open: open(asked, choices, paperId),
  };
};

export const firstOpenPaper = (criteria: readonly Asked[], choices: Choices, paperIds: readonly string[]) =>
  paperIds.find((paperId) => criteria.some((asked) => open(asked, choices, paperId)));

/** Where a paper's submit leads: another paper, or the overall answer. */
export type Step = { to: "paper"; paperId: string } | { to: "overall" };

/** Where a paper's submit leads: the first other paper not done after it,
 *  wrapping round to those before it, else the overall answer. The submit
 *  itself waits on `paperDone`. */
export const nextPaper = (
  criteria: readonly Asked[],
  choices: Choices,
  paperIds: readonly string[],
  paperId: string,
): Step => {
  const at = paperIds.indexOf(paperId);
  const after = [...paperIds.slice(at + 1), ...paperIds.slice(0, Math.max(at, 0))].find(
    (id) => !paperDone(criteria, choices, id),
  );
  return after ? { to: "paper", paperId: after } : { to: "overall" };
};

/** What a paper still lacks, in words, as `toGive` names the question's: each
 *  criterion missing its required answer, then the reason for each missing its
 *  required reason. */
export const paperToGive = (criteria: readonly Asked[], choices: Choices, paperId: string): string[] => {
  const drafts = criteria.map((asked) => ({ asked, draft: draftOf(choices, paperId, asked.criterion.criterionId) }));
  return [
    ...drafts.filter(({ asked, draft }) => asked.criterion.required && draft.value === "").map(({ asked }) => asked.criterion.label),
    ...drafts
      .filter(({ asked, draft }) => needsReason(asked.criterion, asked.criterion.required, draft.value) && draft.reason === "")
      .map(({ asked }) => `the reason for ${asked.criterion.label}`),
  ];
};

/** The caller's grade as the overall step holds it. */
export type GradeDraft = Pick<Grade, "grade" | "reason">;

/** What a submission still lacks, in words: the papers with answers to give,
 *  each of the question's own criteria lacking, then the grade and its reason. */
export const toGive = (
  methodology: Methodology,
  paperIds: readonly string[],
  choices: Choices,
  { grade, reason }: GradeDraft,
): string[] => {
  const perPaper = paperCriteria(methodology);
  const papers = paperIds.filter((paperId) => !paperDone(perPaper, choices, paperId)).length;
  const across = questionCriteria(methodology).filter((asked) => lacks(asked, choices, ACROSS));
  const overall = methodology.grade;
  return [
    ...(papers > 0 ? [`answers on ${papers} ${papers === 1 ? "paper" : "papers"}`] : []),
    ...across.map(({ criterion }) => criterion.label),
    ...(overall && grade === "" ? [overall.label] : []),
    ...(overall?.reason === MethodologyCriterion_Reason.Required && reason === ""
      ? [`the reason for ${overall.label}`]
      : []),
  ];
};

/** How the walk's saves stand: a refusal outranks a save under way; once
 *  submitted, the notice says so in place of any. */
export type SaveState = "idle" | "busy" | "done" | "failed";

export const saveState = ({
  submitted,
  failed,
  pending,
  saved,
}: {
  submitted: boolean;
  failed: boolean;
  pending: boolean;
  saved: boolean;
}): SaveState => (submitted ? "idle" : failed ? "failed" : pending ? "busy" : saved ? "done" : "idle");
