import type { Value } from "@metacensus/library-api";
import type { Identity, ProvSource } from "../types";
import type { Passage, ValueRuleSet } from "../model/valueRules";

/** The engine's word for what a task judges, which names its section. */
export type ReviewTaskKind = string;
export type ReviewTaskLevel = "ambiguous" | "clean";

/** The engine's kinds, in the order their sections come first. */
export const REVIEW_TASK_KINDS: readonly ReviewTaskKind[] = [
  "inferred",
  "derived",
  "verbatim",
];
export const REVIEW_TASK_LEVELS: readonly ReviewTaskLevel[] = [
  "ambiguous",
  "clean",
];

export type ReviewIndexTask = {
  id: string;
  /** The review item it judges, as `ReviewItem.key`. */
  item_key: string;
  kind: ReviewTaskKind;
  /** Absent where the engine gives none: the task shows neutral, and is queued. */
  certainty?: ReviewTaskLevel;
  /** The API's review item, as the run's set marks it; absent reads as selected and not mandatory. */
  selected?: boolean;
  mandatory?: boolean;
  title: string;
  source_line: string;
  question_count: number;
  /** Question by question, rows ascending. */
  members: [rowIndex: number, fieldIndex: number][];
};

export type ReviewIndexPaper = {
  paper_id: string;
  fields: string[];
  task_list: ReviewIndexTask[];
};

export type ReviewIndex = {
  run_id: string;
  papers: ReviewIndexPaper[];
};

export type ReviewTaskHeaderState =
  | "row"
  | "study_wide"
  | "none"
  | "study_wide_only"
  | "several";

export type ReviewTaskHeader = {
  text: string;
  detail: string;
  full: string;
  state: ReviewTaskHeaderState;
};

export type ReviewTaskQuestion = {
  field: string;
  value_text: string;
  basis?: string;
  /** Index into the task's `headers`. */
  header?: number;
  /** [header index, rows under it] for a question "In several rows". */
  spans?: [header: number, rows: number][];
  values: ReviewTaskValue[];
};

export type ReviewTaskCitation = {
  location: string;
  label: string;
  quote: string;
  pages: number[];
  resolutions: Record<string, number>;
  /** Index into `evidence.sources`: one representative source. */
  source: number;
};

export type ReviewTaskValue = {
  field: string;
  value: unknown;
  extraction_certainty?: string;
  /** Indices into `evidence.sources`. */
  sources: number[];
  rows: number[];
  /** The rules behind the value, whose passages are objects of `evidence.sources`; absent where no cell names one. */
  rules?: ValueRuleSet;
  /** The cell's first value, whose kind a correction is given in. */
  cell?: Value;
};

export type ReviewTaskDetail = {
  id: string;
  kind: ReviewTaskKind;
  /** As `ReviewIndexTask.certainty`. */
  certainty?: ReviewTaskLevel;
  title: string;
  source_line: string;
  headers: [header: number, rows: number][];
  shared_context?: string;
  questions: ReviewTaskQuestion[];
  citations: ReviewTaskCitation[];
};

export type ReviewSource = Passage & { pdf?: string };

export type ReviewTasksDocument = {
  paper_id: string;
  study_wide: { context: string[]; full: string[] };
  headers: ReviewTaskHeader[];
  /** Row identity by row index (as a string key): `expect_identity`. */
  rows: Record<string, Identity | null>;
  evidence: {
    sources: ReviewSource[];
  };
  tasks: ReviewTaskDetail[];
};

