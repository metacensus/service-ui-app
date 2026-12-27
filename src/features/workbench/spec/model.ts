import {
  AnalysisMeasure_Kind,
  AnalysisSandbox_Kind,
  AnalysisSpec_Part,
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

/** The spec the canvas renders: the latest revision, with a previewed proposal applied when there is one. */
export type SpecView = {
  content: SpecContent;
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

/** The content a new exploration of a run is created with: the run's latest schema version, the sandbox the member chose, and nothing selected. */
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

/** The parts of the question still unset, in the order the canvas lists them: an absent clause, or a measure absent from the wire or `Unspecified`. */
export const missingParts = ({ selection }: SpecContent): AnalysisSpec_Part[] =>
  [
    [AnalysisSpec_Part.Outcome, selection?.outcome],
    [AnalysisSpec_Part.Exposure, selection?.exposure],
    [AnalysisSpec_Part.Comparator, selection?.comparator],
    [AnalysisSpec_Part.Measure, selection?.measure && selection.measure !== AnalysisMeasure_Kind.Unspecified],
  ].flatMap(([part, set]) => (set ? [] : [part as AnalysisSpec_Part]));

/** Whether the question's outcome, exposure, comparator and measure are all set. */
export const isComplete = (content: SpecContent): boolean => missingParts(content).length === 0;
