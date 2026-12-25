import { runEntities } from "@/features/extraction";
import { defaultCounts } from "../spec/counts";
import { draftFor } from "../spec/model";
import {
  Analysis_Status,
  AnalysisSandbox_Kind,
  RunPaper_Outcome,
  type Analysis,
  type AnalysisCounts,
  type AnalysisSpec,
  type ResultSummary,
  type Run,
} from "@metacensus/library-api";

/** The sandbox as it rides in the address and the segmented control. */
export type Sandbox = "python" | "r";

export const SANDBOXES = [
  { value: "python", label: "Python", kind: AnalysisSandbox_Kind.StatsPython },
  { value: "r", label: "R", kind: AnalysisSandbox_Kind.StatsR },
] as const;

export const sandboxOf = (value: unknown): Sandbox | undefined =>
  SANDBOXES.find((s) => s.value === value)?.value;

export const sandboxLabel = (kind: AnalysisSandbox_Kind): string | undefined =>
  SANDBOXES.find((s) => s.kind === kind)?.label;

/** A run offered as a data set, with the counts the contract serves for it. */
export type DataSet = {
  runId: string;
  name: string;
  rows?: number;
  fields?: number;
  papers?: number;
  /** The run's latest schema version, and the counts its frame suggests; undefined until it has a schema. */
  schemaVersion?: string;
  counts?: AnalysisCounts;
};

/** The papers the run extracted, the fields of every schema it adopted, and,
 *  once its results are read, the rows they hold. */
export const dataSetOf = (run: Run, results?: readonly ResultSummary[]): DataSet => {
  return {
    runId: run.id,
    name: run.name,
    papers: run.papers.filter((p) => p.outcome === RunPaper_Outcome.Extracted).length,
    fields: run.frames.length > 0 ? runEntities(run).reduce((sum, entity) => sum + entity.fields.length, 0) : undefined,
    schemaVersion: run.frames.at(-1)?.version,
    counts: defaultCounts(run.frames.at(-1)?.entities ?? []),
    rows: results?.reduce((sum, result) => sum + result.rows, 0),
  };
};

const count = (n: number, noun: string) =>
  `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`;

/** The data set's counts in words; a count the contract does not serve is left out. */
export const dataSetCounts = ({ rows, fields, papers }: DataSet): string =>
  [
    rows === undefined ? undefined : count(rows, "row"),
    fields === undefined ? undefined : count(fields, "field"),
    papers === undefined ? undefined : count(papers, "paper"),
  ]
    .filter(Boolean)
    .join(" · ");

/** What Start creates: the data set's run at its latest schema version, in the sandbox chosen, with the counts its frame suggests. */
export const startContent = ({ runId, schemaVersion, counts }: DataSet, sandbox: Sandbox) =>
  draftFor(runId, schemaVersion ?? "", SANDBOXES.find((s) => s.value === sandbox)!.kind, counts);

/** An exploration's address: its spec's id, and its sandbox until its first run. */
export const specTarget = (topicId: string, analysisSpecId: string, sandbox: Sandbox | undefined) =>
  ({
    to: "/topics/$topicId/topic-workbench/$analysisSpecId",
    params: { topicId, analysisSpecId },
    search: { sandbox },
  }) as const;

/** One past exploration: a spec at its latest revision, with what its analyses add. */
export type Exploration = {
  id: string;
  name: string;
  runId: string;
  /** From the latest analysis; undefined until the exploration has run. */
  sandbox?: AnalysisSandbox_Kind;
  results: number;
  ownerId: string;
  recorded?: string;
};

/** The specs joined to their analyses, newest first. `ListAnalyses` is oldest
 *  first, so the last of a spec's analyses is its latest. */
export const explorations = (
  specs: readonly AnalysisSpec[],
  analyses: readonly Analysis[],
): Exploration[] =>
  specs
    .map((spec): Exploration => {
      const own = analyses.filter((a) => a.analysisSpecId === spec.id);
      return {
        id: spec.id,
        name: spec.question || "New exploration",
        runId: spec.selection?.runId ?? "",
        sandbox: own.at(-1)?.sandbox,
        results: own.filter((a) => a.status === Analysis_Status.Complete).length,
        ownerId: spec.userId,
        recorded: spec.recorded,
      };
    })
    .reverse();

export type Whose = "yours" | "everyones";

export const forWhose = (
  all: readonly Exploration[],
  whose: Whose,
  selfId: string | undefined,
): readonly Exploration[] => (whose === "yours" ? all.filter((e) => e.ownerId === selfId) : all);
