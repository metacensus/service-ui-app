import {
  Prop_Type,
  RunPaper_Outcome,
  Vote_Position,
  type Judgment,
  type PropSigned,
  type ResultSummary,
  type Run,
  type ReviewSet,
  type VoteSigned,
} from "@metacensus/library-api";
import type { Meter } from "@metacensus/library-ui";
import type { ComponentProps } from "react";
import type { Prop } from "../../../../types/Prop";
import { timeOf } from "./since";
import { counted } from "./text";

/** The topic's scientific question: its newest `TopicQuestion` prop. */
export function questionOf(props: readonly PropSigned[]): Prop | null {
  return props
    .filter((prop): prop is Prop => prop.content?.type === Prop_Type.TopicQuestion)
    .reduce<Prop | null>(
      (newest, prop) => (!newest || (prop.recorded ?? "") > (newest.recorded ?? "") ? prop : newest),
      null
    );
}

const positions = [
  { position: Vote_Position.For, label: "For", tone: "positive" },
  { position: Vote_Position.Against, label: "Against", tone: "problem" },
  { position: Vote_Position.Abstain, label: "Abstain", tone: "neutral" },
] as const;

/** Withdrawn votes do not stand. */
export function voteMeters(votes: readonly VoteSigned[]) {
  const standing = votes.filter((vote) => !vote.removal);
  return standing.length === 0
    ? []
    : positions.map(({ position, label, tone }) => {
        const value = standing.filter((vote) => vote.content?.position === position).length;
        return {
          label,
          value,
          max: standing.length,
          valueText: `${value} of ${counted(standing.length, "vote", "votes")}`,
          tone,
        } satisfies ComponentProps<typeof Meter>;
      });
}

const recordedAt = (run: Run) => (Number.isNaN(timeOf(run.recorded)) ? -Infinity : timeOf(run.recorded));

/** The topic's latest run: the one most recently `recorded`, the first listed of a tie; null with none. */
export const latestRun = (runs: readonly Run[]): Run | null =>
  runs.reduce<Run | null>((latest, run) => (latest === null || recordedAt(run) > recordedAt(latest) ? run : latest), null);

/** Items judged of the items a count covers. */
export type Progress = { judged: number; total: number };

export type PaperProgress = { paperId: string; overall: Progress };

/** What the dashboard shows of the topic's latest run. */
export type ExtractionSummary = {
  extracted: number;
  failed: number;
  rows: number;
  /** Every selected item, the run-wide set's included. */
  overall: Progress;
  /** The extracted papers, in the run's order. */
  papers: PaperProgress[];
  /** The run-wide set's selected items: those spanning papers, such as rules and vocabulary entries. */
  runWide: Progress;
};

const count = (progress: Progress, judged: boolean): Progress => ({
  judged: progress.judged + (judged ? 1 : 0),
  total: progress.total + 1,
});

const none: Progress = { judged: 0, total: 0 };

/**
 * The run's extraction progress: the items counted are each review set's selected items, the run-wide set's included
 * (its `paperId` is empty); an item is judged when any member's judgment of the run holds its key.
 */
export function extractionSummary(
  run: Run,
  results: readonly ResultSummary[],
  reviewSets: readonly ReviewSet[],
  judgments: readonly Judgment[]
): ExtractionSummary {
  const judgedKeys = new Set(judgments.map((judgment) => judgment.itemKey));
  const perPaper = new Map<string, Progress>();
  let overall = none;
  let runWide = none;

  for (const set of reviewSets) {
    for (const item of set.reviewItems) {
      const judged = judgedKeys.has(item.key);
      if (!item.selected) continue;
      overall = count(overall, judged);
      if (set.paperId === "") {
        runWide = count(runWide, judged);
        continue;
      }
      perPaper.set(set.paperId, count(perPaper.get(set.paperId) ?? none, judged));
    }
  }

  const papers = run.papers
    .filter((paper) => paper.outcome === RunPaper_Outcome.Extracted)
    .map(({ paperId }) => ({ paperId, overall: perPaper.get(paperId) ?? none }));

  return {
    extracted: papers.length,
    failed: run.papers.filter((paper) => paper.outcome === RunPaper_Outcome.Failed).length,
    rows: results.reduce((sum, result) => sum + result.rows, 0),
    overall,
    papers,
    runWide,
  };
}
