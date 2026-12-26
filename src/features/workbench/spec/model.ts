import {
  AnalysisMeasure_Kind,
  AnalysisSandbox_Kind,
  type AnalysisComparability,
  type AnalysisCounts,
  type AnalysisSelection,
  type AnalysisSpec,
  type AnalysisSpecCreateRequest,
} from "@metacensus/library-api";

/** What a member or the agent writes: the spec without its topic or anything the server fills. */
export type SpecContent = Omit<AnalysisSpecCreateRequest, "topicId">;

/** A change to the spec. Each part given replaces its own, and `selection` and
 *  `comparability` are merged one level down, so a patch names only the clauses
 *  it changes: `{ selection: { measure } }`. */
export type SpecPatch = {
  question?: string;
  selection?: Partial<AnalysisSelection>;
  comparability?: Partial<AnalysisComparability>;
  plan?: SpecContent["plan"];
  sandbox?: AnalysisSandbox_Kind;
};

/** A write's change: a patch, or one worked out from the content the write applies to, which is what the write before it left. */
export type SpecChange = SpecPatch | ((content: SpecContent) => SpecPatch);

/** The spec the canvas renders: the latest revision, or a new exploration held
 *  in the app, with a previewed proposal applied when there is one. */
export type SpecView = {
  content: SpecContent;
  /** The revision it stands on; undefined while a new exploration is held. */
  revision?: number;
  /** The proposal previewed over it, if any; the sections mark what it changes. */
  proposed?: SpecPatch;
};

export const contentOf = ({ question, selection, comparability, plan, sandbox }: AnalysisSpec): SpecContent => ({
  question,
  selection,
  comparability,
  plan,
  sandbox,
});

const EMPTY_COMPARABILITY: AnalysisComparability = { variants: [], studies: [], overlaps: [], exclusions: [] };

/** A new exploration of a run, at the run's latest schema version, in the sandbox the member chose, with nothing selected but the counts the frame suggests. */
export const draftFor = (
  runId: string,
  schemaVersion: string,
  sandbox = AnalysisSandbox_Kind.Unspecified,
  counts?: AnalysisCounts,
): SpecContent => ({
  question: "",
  selection: {
    runId,
    schemaVersion,
    measure: AnalysisMeasure_Kind.Unspecified,
    includeDerived: false,
    filters: [],
    counts,
    tally: "",
  },
  comparability: EMPTY_COMPARABILITY,
  plan: [],
  sandbox,
});

export const applyPatch = (content: SpecContent, patch: SpecPatch): SpecContent => ({
  question: patch.question ?? content.question,
  selection: patch.selection && content.selection ? { ...content.selection, ...patch.selection } : content.selection,
  comparability: patch.comparability
    ? { ...(content.comparability ?? EMPTY_COMPARABILITY), ...patch.comparability }
    : content.comparability,
  plan: patch.plan ?? content.plan,
  sandbox: patch.sandbox ?? content.sandbox,
});

/** Whether a selection can be created: its outcome, exposure, comparator and measure are set. */
export const isComplete = ({ selection }: SpecContent): boolean =>
  Boolean(
    selection?.outcome &&
      selection.exposure &&
      selection.comparator &&
      selection.measure !== AnalysisMeasure_Kind.Unspecified,
  );
