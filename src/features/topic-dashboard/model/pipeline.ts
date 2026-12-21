import type { PaperRow } from "@/features/papers";
import { Prop_Type, RunPaper_Outcome, type Member, type PropSigned, type Run, type VoteSigned } from "@metacensus/library-api";
import { latestRun } from "./index";
import { pagesOf } from "./pages";
import { isNewer, timeOf, type Since } from "./since";
import { tally, type Majority } from "./tally";
import { plural } from "./text";

/** Everything the pipeline reads, each as the API served it. */
export type PipelineRecords = {
  papers: readonly PaperRow[];
  /** The screening and eligibility proposals. */
  props: readonly PropSigned[];
  votes: readonly VoteSigned[];
  runs: readonly Run[];
  members: readonly Member[];
};

/** How many papers stand in one state of a row; it links to the page holding them. */
export type Segment = {
  key: string;
  count: number;
  /** The state: "for", "against", "no majority yet", "extracted". */
  state: string;
  /** What the segment says beside its row: the count, its unit and the state. */
  text: string;
  /** What the segment says on hover and to assistive technology: the row, then `text`. */
  title: string;
  /** How the segment is drawn. */
  tone: "positive" | "problem" | "neutral" | "progress";
  to: string;
};

export type Row = {
  key: string;
  name: string;
  /** What the row says beyond its segments, such as which run it reads. */
  note?: string;
  /** What the row says when it has no segments. */
  empty: string;
  segments: Segment[];
};

export type NewestPaper = { paperId: string; isNew: boolean };

export type Pipeline = {
  /** The topic's papers: the scale every row shares. */
  total: number;
  rows: Row[];
  /** Whether any paper has a screening or eligibility proposal. */
  proposed: boolean;
  newest: NewestPaper[];
};

const NEWEST = 6;

const unit = (n: number) => plural(n, "paper", "papers");

const byRecorded = <T extends { recorded?: string }>(a: T, b: T) => (timeOf(b.recorded) || 0) - (timeOf(a.recorded) || 0);

/** A paper's latest standing proposal of one type, by when it was recorded, the later listed of a tie. */
function latestPerPaper(props: readonly PropSigned[], type: Prop_Type, papers: ReadonlySet<string>): PropSigned[] {
  const latest = new Map<string, PropSigned>();
  for (const prop of props) {
    const paperId = prop.content?.subject?.paperId;
    if (prop.removal || prop.content?.type !== type || !paperId || !papers.has(paperId)) continue;
    const held = latest.get(paperId);
    if (!held || (prop.recorded ?? "") >= (held.recorded ?? "")) latest.set(paperId, prop);
  }
  return [...latest.values()];
}

const MAJORITY: Record<Majority, { state: string; tone: Segment["tone"] }> = {
  for: { state: "for", tone: "positive" },
  against: { state: "against", tone: "problem" },
  open: { state: "no majority yet", tone: "neutral" },
};

/**
 * Where the topic's papers stand: how many are in the topic, how screening and eligibility proposals stand, and what the
 * latest run read. Each proposal row splits its papers by the majority of those who were members when the proposal was
 * made, a tally and not a decision; the run row splits the latest run's papers by outcome.
 */
export function pipeline(topicId: string, records: PipelineRecords, since: Since): Pipeline {
  const pages = pagesOf(topicId);
  const papersPage = pages.papers;
  const ids = new Set(records.papers.map((paper) => paper.id));
  const segment = (row: string, key: string, count: number, state: string, tone: Segment["tone"], to: string): Segment => ({
    key,
    count,
    state,
    text: `${count} ${unit(count)} ${state}`,
    title: `${row}: ${count} ${unit(count)}, ${state}`,
    tone,
    to,
  });

  const proposals = (key: string, name: string, type: Prop_Type): Row => {
    const counts: Record<Majority, number> = { for: 0, against: 0, open: 0 };
    for (const prop of latestPerPaper(records.props, type, ids)) counts[tally(prop, records.votes, records.members).majority] += 1;
    return {
      key,
      name,
      empty: "no papers",
      segments: (Object.keys(MAJORITY) as Majority[])
        .filter((majority) => counts[majority] > 0)
        .map((majority) => segment(name, majority, counts[majority], MAJORITY[majority].state, MAJORITY[majority].tone, papersPage)),
    };
  };

  const latest = latestRun(records.runs);
  const outcomes = (name: string): Segment[] => {
    const count = (outcome: RunPaper_Outcome) =>
      (latest?.papers ?? []).filter((paper) => paper.outcome === outcome && ids.has(paper.paperId)).length;
    const extracted = count(RunPaper_Outcome.Extracted);
    const failed = count(RunPaper_Outcome.Failed);
    const to = pages.extraction;
    return [
      ...(extracted > 0 ? [segment(name, "extracted", extracted, "extracted", "positive", to)] : []),
      ...(failed > 0 ? [segment(name, "failed", failed, "failed", "problem", to)] : []),
    ];
  };

  const screen = proposals("screen", "Title and abstract", Prop_Type.PaperScreen);
  const eligible = proposals("eligible", "Full text", Prop_Type.PaperEligible);
  const rows: Row[] = [
    {
      key: "topic",
      name: "In the topic",
      empty: "no papers",
      segments: records.papers.length > 0 ? [segment("In the topic", "all", records.papers.length, "in the topic", "progress", papersPage)] : [],
    },
    screen,
    eligible,
    { key: "run", name: "Read by the latest run", note: latest?.name, empty: "no papers read", segments: outcomes("Read by the latest run") },
  ];

  const newest = [...records.papers]
    .sort((a, b) => byRecorded(a, b) || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .slice(0, NEWEST)
    .map((paper) => ({ paperId: paper.id, isNew: isNewer(paper.recorded, since) }));

  return { total: records.papers.length, rows, proposed: screen.segments.length + eligible.segments.length > 0, newest };
}
