import {
  Prop_Type,
  RunPaper_Outcome,
  type Judgment,
  type Member,
  type PropSigned,
  type ResultSummary,
  type Run,
  type ReviewSet,
  type VoteSigned,
} from "@metacensus/library-api";
import { counted, type Meter } from "@metacensus/library-ui";
import type { ComponentProps } from "react";
import type { Prop } from "../../../../types/Prop";
import { tally } from "./tally";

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
  { key: "for", label: "For", tone: "positive" },
  { key: "against", label: "Against", tone: "problem" },
  { key: "abstain", label: "Abstain", tone: "neutral" },
] as const;

/**
 * The meters for `prop`: each position's count out of the members who could vote on it, counted as `tally` counts them; or,
 * when no member's vote stands, the sentence that says why there is nothing to show.
 */
export function voteMeters(prop: PropSigned, votes: readonly VoteSigned[], members: readonly Member[]) {
  const counts = tally(prop, votes, members);
  if (counts.for + counts.against + counts.abstain === 0) {
    const cast = votes.some((vote) => !vote.removal && vote.content?.propId === prop.id);
    return { empty: cast ? "No member has voted yet." : "No votes cast yet." };
  }
  return {
    meters: positions.map(({ key, label, tone }) => ({
      label,
      value: counts[key],
      max: counts.eligible,
      valueText: `${counts[key]} of ${counted(counts.eligible, "member", "members")}`,
      tone,
    }) satisfies ComponentProps<typeof Meter>),
  };
}

/** Items judged of the items a count covers. */
type Progress = { judged: number; total: number };

type PaperProgress = { paperId: string; overall: Progress };

/** How far the review of the topic's selected run has come. */
export type ReviewProgress = {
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

/** The rows the run's results hold. */
export const resultRows = (results: readonly ResultSummary[]) => results.reduce((sum, result) => sum + result.rows, 0);

/**
 * The run's review progress: the items counted are each review set's selected items, the run-wide set's included
 * (its `paperId` is empty); an item is judged when any member's judgment of the run holds its key.
 */
export function reviewProgress(run: Run, reviewSets: readonly ReviewSet[], judgments: readonly Judgment[]): ReviewProgress {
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

  return { overall, papers, runWide };
}
