import type { Question } from "@metacensus/library-api";
import type { DataTableSort } from "@metacensus/library-ui";
import { holderNames, holdOf, stateLabel, stateOf, type Person, type QuestionState } from "./evidenceQuestion";

/** The question table's state, which the page holds and DataTable filters, sorts and pages the rows by. */
export type QuestionTableState = {
  q: string;
  category: string[];
  state: QuestionState[];
  /** `undefined` keeps the topic's order. */
  sort?: DataTableSort;
  /** Zero-based. */
  page: number;
  pageSize: number;
  open: string[];
};

export const INITIAL_TABLE: QuestionTableState = { q: "", category: [], state: [], page: 0, pageSize: 25, open: [] };

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

/** The questions the address's search, categories and states pass, for a view that draws no table to pass them.
 *  The search reads each column's text, all five fields at every width. DataTable's own search skips a column its `hideBelow`
 *  hides at a narrow width, so a search on a held-by name or a reference count can pass a question here that the table, narrow,
 *  does not. That is acceptable: the views that call this draw no table, and a person who types a search sees every question it counts. */
export function addressed(questions: readonly Question[], people: readonly Person[], s: QuestionTableState): Question[] {
  return questions.filter((q) => {
    const fields = [q.text, q.category, String(q.paperIds.length), stateLabel[stateOf(q)], holderNames(q, people)];
    return (
      (s.q === "" || fields.some((field) => fold(field).includes(fold(s.q)))) &&
      (s.category.length === 0 || s.category.includes(q.category)) &&
      (s.state.length === 0 || s.state.includes(stateOf(q)))
    );
  });
}

export const claimable = (shown: readonly Question[], userId: string | undefined): Question[] =>
  shown.filter((q) => !holdOf(q, userId));
