import type { Hold, Question } from "@metacensus/library-api";

export type QuestionState = "unclaimed" | "held" | "answered";

export const QUESTION_STATES: readonly QuestionState[] = ["unclaimed", "held", "answered"];

export const stateLabel: Record<QuestionState, string> = {
  unclaimed: "Unclaimed",
  held: "Held",
  answered: "Answered",
};

/** A hold is answered once its member has submitted their review, else held. */
const holdState = (h: Hold): QuestionState => (h.submitted ? "answered" : "held");

/** The holds still held. */
export const holdsOf = (q: Question): Hold[] => q.holders.filter((h) => h.held);

export function stateOf(q: Question): QuestionState {
  const holds = holdsOf(q);
  if (holds.length === 0) return "unclaimed";
  return holds.every((h) => holdState(h) === "answered") ? "answered" : "held";
}

export const holdOf = (q: Question, userId: string | undefined): Hold | undefined =>
  holdsOf(q).find((h) => h.userId === userId);

/** The question as one member holds it; `undefined` when they hold none of it. */
export function stateFor(q: Question, userId: string | undefined): QuestionState | undefined {
  const hold = holdOf(q, userId);
  return hold && holdState(hold);
}

/** A member's questions as they hold them, open and answered apart; every holder keeps their own. */
export function heldBy(questions: readonly Question[], userId: string | undefined) {
  const mine = questions.flatMap((q) => {
    const state = stateFor(q, userId);
    return state ? [{ q, state }] : [];
  });
  return {
    open: mine.filter((m) => m.state === "held").map((m) => m.q),
    answered: mine.filter((m) => m.state === "answered").map((m) => m.q),
  };
}

export const categoriesOf = (questions: readonly Question[]): string[] => [
  ...new Set(questions.map((q) => q.category)),
];

export function groupBy<K extends string>(
  questions: readonly Question[],
  keys: readonly K[],
  keyOf: (q: Question) => K,
): Record<K, Question[]> {
  const groups = Object.fromEntries(keys.map((k) => [k, [] as Question[]])) as Record<K, Question[]>;
  for (const q of questions) groups[keyOf(q)].push(q);
  return groups;
}

/**
 * The papers withheld from a member, each with the open questions that withhold it, in the given order.
 * A question is open to a member who holds it while some holder has not submitted; it withholds every
 * paper it rests on, so no member's answers or model output reach a holder before all have submitted.
 */
export function withheldPapers(questions: readonly Question[], userId: string | undefined): Map<string, Question[]> {
  const withheld = new Map<string, Question[]>();
  for (const q of questions) {
    if (!holdOf(q, userId) || stateOf(q) !== "held") continue;
    for (const paperId of q.paperIds) withheld.set(paperId, [...(withheld.get(paperId) ?? []), q]);
  }
  return withheld;
}

/** Why a paper is hidden, in the words every view shares. */
export const withheldReason = (open: readonly Question[]): string =>
  `Hidden until every holder of ${open.map((q) => `\u201c${q.text}\u201d`).join(" and ")} has submitted.`;
