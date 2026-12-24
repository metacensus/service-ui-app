import type { Question } from "@metacensus/library-api";
import type { DataTableSort } from "@metacensus/library-ui";
import { categoriesOf, holdOf, QUESTION_STATES, stateLabel, stateOf, type QuestionState } from "./evidenceQuestion";

/** The question table's state, in the address's own vocabulary: state keys, not labels. */
export type QuestionTableState = {
  /** The table's filter. */
  q: string;
  /** Category names chosen in the facet. */
  category: string[];
  state: QuestionState[];
  /** `undefined` keeps the topic's order. */
  sort?: DataTableSort;
  /** Zero-based. */
  page: number;
  pageSize: number;
  /** The ids of the questions whose band is open. */
  open: string[];
};

export const INITIAL_TABLE: QuestionTableState = { q: "", category: [], state: [], page: 0, pageSize: 25, open: [] };

type Named = { id: string; name: string };

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

/** `text` is contained, ignoring case and accents, in the question's text, its category or a holder's name. */
export function matches(q: Question, people: readonly Named[], text: string): boolean {
  if (text === "") return true;
  const holders = q.holders.filter((h) => h.held).map((h) => people.find((p) => p.id === h.userId)?.name ?? h.userId);
  return [q.text, q.category, ...holders].some((field) => fold(field).includes(fold(text)));
}

const passes = (q: Question, people: readonly Named[], s: QuestionTableState, except?: "category" | "state") =>
  matches(q, people, s.q) &&
  (except === "category" || s.category.length === 0 || s.category.includes(q.category)) &&
  (except === "state" || s.state.length === 0 || s.state.includes(stateOf(q)));

const collator = new Intl.Collator(undefined, { numeric: true });

function compare(questions: readonly Question[], column: string): (a: Question, b: Question) => number {
  const order = categoriesOf(questions);
  switch (column) {
    case "category":
      return (a, b) => order.indexOf(a.category) - order.indexOf(b.category);
    case "state":
      return (a, b) => QUESTION_STATES.indexOf(stateOf(a)) - QUESTION_STATES.indexOf(stateOf(b));
    case "papers":
      return (a, b) => a.paperIds.length - b.paperIds.length;
    case "text":
      return (a, b) => collator.compare(a.text, b.text);
    default:
      return () => 0;
  }
}

/** Every row that passes the filter and both facets, sorted: all pages. */
export function shownQuestions(questions: readonly Question[], people: readonly Named[], s: QuestionTableState): Question[] {
  const rows = questions.filter((q) => passes(q, people, s));
  if (!s.sort) return rows;
  const by = compare(questions, s.sort.column);
  const sign = s.sort.direction === "descending" ? -1 : 1;
  return rows.sort((a, b) => sign * by(a, b));
}

/** The page of `shown` the state names, the page clamped to the last. */
export function pageOf(shown: readonly Question[], s: QuestionTableState): { rows: Question[]; page: number } {
  const last = Math.max(0, Math.ceil(shown.length / s.pageSize) - 1);
  const page = Math.min(Math.max(0, s.page), last);
  return { rows: shown.slice(page * s.pageSize, (page + 1) * s.pageSize), page };
}

/** Each value's rows (a state by its label, as DataTable shows it) that pass the filter and the other facet. */
export function facetCounts(
  questions: readonly Question[],
  people: readonly Named[],
  s: QuestionTableState,
  column: "category" | "state",
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const q of questions) {
    if (!passes(q, people, s, column)) continue;
    const key = column === "category" ? q.category : stateLabel[stateOf(q)];
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** The shown questions the member does not yet hold. */
export const claimable = (shown: readonly Question[], userId: string | undefined): Question[] =>
  shown.filter((q) => !holdOf(q, userId));
