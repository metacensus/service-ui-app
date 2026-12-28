import type { Hold, Question } from "@metacensus/library-api";

export type QuestionState = "unclaimed" | "held" | "answered";

export type Person = { id: string; name: string };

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

/** Whether no member holds the question. */
export const isUnclaimed = (q: Question): boolean => stateOf(q) === "unclaimed";

export const holdOf = (q: Question, userId: string | undefined): Hold | undefined =>
  holdsOf(q).find((h) => h.userId === userId);

/** The question as one member holds it; `undefined` when they hold none of it. */
function stateFor(q: Question, userId: string | undefined): QuestionState | undefined {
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

/** A question withholds every paper it rests on while a holder has yet to submit. */
export function withheldPapers(questions: readonly Question[], userId: string | undefined): Map<string, Question[]> {
  const withheld = new Map<string, Question[]>();
  for (const q of questions) {
    if (!holdOf(q, userId) || stateOf(q) !== "held") continue;
    for (const paperId of q.paperIds) withheld.set(paperId, [...(withheld.get(paperId) ?? []), q]);
  }
  return withheld;
}

export const withheldReason = (open: readonly Question[]): string =>
  `Hidden until every holder of ${open.map((q) => `\u201c${q.text}\u201d`).join(" and ")} has submitted.`;

/** The open questions withholding any paper, each once, in the order they first withhold one. */
export const openQuestions = (withheld: ReadonlyMap<string, readonly Question[]>): Question[] => [
  ...new Set([...withheld.values()].flat()),
];

/** A member by name, or by id while the name is not at hand. */
export const personName = (people: readonly Person[], userId: string): string =>
  people.find((p) => p.id === userId)?.name ?? userId;

export const holderNames = (q: Question, people: readonly Person[]): string =>
  holdsOf(q).map((h) => personName(people, h.userId)).join(", ");
