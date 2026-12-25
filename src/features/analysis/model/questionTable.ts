import type { Question } from "@metacensus/library-api";
import type { DataTableSort } from "@metacensus/library-ui";
import { holdOf, type QuestionState } from "./evidenceQuestion";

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

export const claimable = (shown: readonly Question[], userId: string | undefined): Question[] =>
  shown.filter((q) => !holdOf(q, userId));
