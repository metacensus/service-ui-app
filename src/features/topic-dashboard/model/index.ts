import { byPaper, screeningOf, type PaperRow } from "@/features/papers";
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
          valueText: `${value} of ${standing.length} ${standing.length === 1 ? "vote" : "votes"}`,
          tone,
        } satisfies ComponentProps<typeof Meter>;
      });
}

/** How many statements the dashboard previews. */
const STATEMENT_LIMIT = 3;

/** The statements the dashboard previews, oldest first so the order matches the seeded order. */
export function dashboardStatements(props: readonly PropSigned[], limit = STATEMENT_LIMIT): Prop[] {
  return props
    .filter((p): p is Prop => p.content?.type === Prop_Type.Statement)
    .sort((a, b) => new Date(a.recorded ?? 0).getTime() - new Date(b.recorded ?? 0).getTime())
    .slice(0, limit);
}

export type ActionItem = {
  kind: "Statement" | "Paper" | "Run";
  /** The prop the item asks a vote on, or the paper or run whose review items wait on a judgment. */
  id: string;
  /** What the item asks, in words: the verb or the count, leading into `paperId`'s name when it has one. */
  label: string;
  /** The topic paper the item concerns, named as a link to `to`. */
  paperId?: string;
  to: string;
};

export type ActionGroup = {
  category: string;
  items: ActionItem[];
};

/** What the user can act on in the topic, given the user's own votes, by category, in the order the card lists them; a category with nothing in it is left out. */
export function actionItems(
  topicId: string,
  props: readonly PropSigned[],
  myVotes: readonly VoteSigned[],
  papers: readonly PaperRow[],
  screening: readonly PropSigned[],
  review: ExtractionSummary | null = null
): ActionGroup[] {
  const voted = new Set(myVotes.filter((vote) => !vote.removal).map((vote) => vote.content?.propId));
  const open = (prop: PropSigned) => !prop.removal && !voted.has(prop.id);
  const screenings = byPaper(screening);

  const groups: ActionGroup[] = [
    {
      category: "Vote on consensus statements",
      items: props
        .filter((p): p is Prop => p.content?.type === Prop_Type.Statement && open(p))
        .map((p) => ({ kind: "Statement", id: p.id, label: p.content.description, to: `/topics/${topicId}/topic-consensus-statements` })),
    },
    {
      category: "Screen papers",
      items: papers.flatMap((paper) =>
        (screenings.get(paper.id) ?? []).filter(open).flatMap((prop): ActionItem[] => {
          const screened = prop.content && screeningOf(prop.content.type);
          return screened
            ? [{ kind: "Paper", id: prop.id, label: `${screened.label}:`, paperId: paper.id, to: `/topics/${topicId}/topic-papers/${paper.id}` }]
            : [];
        })
      ),
    },
    { category: "Review data extractions", items: reviewItems(topicId, review) },
  ];
  return groups.filter((group) => group.items.length > 0);
}

const unjudged = ({ judged, total }: Progress) => `${total - judged} of ${total} items unjudged`;

/**
 * The latest run's selected review items no member has judged: one item per extracted paper with any, and one for the
 * run-wide set's, each leading to the review workspace.
 */
function reviewItems(topicId: string, review: ExtractionSummary | null): ActionItem[] {
  if (!review) return [];
  const to = `/topics/${topicId}/topic-review`;
  const open = review.papers.filter(({ overall }) => overall.judged < overall.total);
  const items: ActionItem[] = open.map(({ paperId, overall }) => ({
    kind: "Paper",
    id: paperId,
    label: `${unjudged(overall)} in`,
    paperId,
    to,
  }));
  const { runWide } = review;
  if (runWide.judged < runWide.total) items.push({ kind: "Run", id: "run-wide", label: `Items spanning papers: ${unjudged(runWide)}`, to });
  return items;
}

/** Items judged of the items a count covers. */
export type Progress = { judged: number; total: number };

export type PaperProgress = { paperId: string; overall: Progress; byKind: Readonly<Record<string, Progress>> };

/** What the extraction and analysis-readiness cards show of the topic's latest run. */
export type ExtractionSummary = {
  extracted: number;
  failed: number;
  rows: number;
  overall: Progress;
  /** Progress per item kind, as the engine names them, over every selected item, the run-wide set's included. */
  byKind: Readonly<Record<string, Progress>>;
  /** The kinds in `byKind`, sorted. */
  kinds: string[];
  /** The extracted papers, in the run's order. */
  papers: PaperProgress[];
  /** Papers whose selected items are all judged; one with none selected has nothing to review. */
  papersJudged: number;
  /** The run-wide set's selected items: those spanning papers, such as rules and vocabulary entries. */
  runWide: Progress;
  /** Mandatory items judged of all of them, selected or not; a total of 0 means no item is mandatory. */
  mandatory: Progress;
};

const count = (progress: Progress, judged: boolean): Progress => ({
  judged: progress.judged + (judged ? 1 : 0),
  total: progress.total + 1,
});

const none: Progress = { judged: 0, total: 0 };

/**
 * The run's extraction progress. Apart from `mandatory`, the items counted are each review set's selected items, the
 * run-wide set's included (its `paperId` is empty); an item is judged when any member's judgment of the run holds its key.
 */
export function extractionSummary(
  run: Run,
  results: readonly ResultSummary[],
  reviewSets: readonly ReviewSet[],
  judgments: readonly Judgment[]
): ExtractionSummary {
  const judgedKeys = new Set(judgments.map((judgment) => judgment.itemKey));
  const perPaper = new Map<string, { overall: Progress; byKind: Record<string, Progress> }>();
  const byKind: Record<string, Progress> = {};
  let overall = none;
  let runWide = none;
  let mandatory = none;

  for (const set of reviewSets) {
    for (const item of set.reviewItems) {
      const judged = judgedKeys.has(item.key);
      if (item.mandatory) mandatory = count(mandatory, judged);
      if (!item.selected) continue;
      overall = count(overall, judged);
      byKind[item.kind] = count(byKind[item.kind] ?? none, judged);
      if (set.paperId === "") {
        runWide = count(runWide, judged);
        continue;
      }
      const paper = perPaper.get(set.paperId) ?? { overall: none, byKind: {} };
      paper.overall = count(paper.overall, judged);
      paper.byKind[item.kind] = count(paper.byKind[item.kind] ?? none, judged);
      perPaper.set(set.paperId, paper);
    }
  }

  const papers = run.papers
    .filter((paper) => paper.outcome === RunPaper_Outcome.Extracted)
    .map(({ paperId }) => ({ paperId, ...(perPaper.get(paperId) ?? { overall: none, byKind: {} }) }));

  return {
    extracted: papers.length,
    failed: run.papers.filter((paper) => paper.outcome === RunPaper_Outcome.Failed).length,
    rows: results.reduce((sum, result) => sum + result.rows, 0),
    overall,
    byKind,
    kinds: Object.keys(byKind).sort(),
    papers,
    papersJudged: papers.filter(({ overall }) => overall.judged === overall.total).length,
    runWide,
    mandatory,
  };
}

export type HeatCellTone = "none" | "open" | "started" | "most" | "done";

/** A heatmap cell's colour band from its share of judged items. */
export function heatCellTone({ judged, total }: Progress): HeatCellTone {
  if (total === 0) return "none";
  if (judged === total) return "done";
  if (judged === 0) return "open";
  return judged / total >= 0.5 ? "most" : "started";
}
