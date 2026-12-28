import {
  RunPaper_Outcome,
  type Judgment,
  type ResultSummary,
  type Run,
  type ReviewSet,
} from "@metacensus/library-api";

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
