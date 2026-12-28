import { type ExtractionTab } from "@/lib/extractionTab";
import { plural } from "@metacensus/library-ui";
import { runSelection } from "@/features/extraction";
import type { PaperRow } from "@/features/papers";
import { Prop_Type, RunPaper_Outcome, type Member, type PropSigned, type Run, type VoteSigned } from "@metacensus/library-api";
import { pagesOf } from "./pages";
import { isNewer, timeOf, type Since } from "./since";
import { tally, type Majority } from "./tally";

/** Everything the pipeline reads, each as the API served it; a row whose reads have not arrived says so. The papers are the scale every row shares, so the pipeline waits on them. */
export type PipelineRecords = {
  papers: readonly PaperRow[];
  /** The screening and eligibility proposals. */
  props?: readonly PropSigned[];
  votes?: readonly VoteSigned[];
  runs?: Run[];
  /** The run the URL names. */
  runId?: string;
  members?: readonly Member[];
};

/** The reads a row can lack, as a reader names them. */
export const PIPELINE_READS = { props: "screening proposals", votes: "votes", runs: "runs", members: "members" } as const;
export type PipelineRead = keyof typeof PIPELINE_READS;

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
  /** The reads the row needs that have not arrived; it has no segments until they do. */
  missing: PipelineRead[];
  segments: Segment[];
};

type NewestPaper = { paperId: string; isNew: boolean };

export type Pipeline = {
  /** The topic's papers: the scale every row shares. */
  total: number;
  rows: Row[];
  /** Whether any paper has a screening or eligibility proposal. */
  proposed: boolean;
  newest: NewestPaper[];
};

const RUN_ROW = "Read by the run";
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
 * selected run read. Each proposal row splits its papers by the majority of those who were members when the proposal was
 * made, a tally and not a decision; the run row splits the selected run's papers by outcome.
 */
export function pipeline(topicId: string, records: PipelineRecords, since: Since | null, extraction?: ExtractionTab): Pipeline {
  const pages = pagesOf(topicId, extraction);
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

  const lacking = (...reads: PipelineRead[]) => reads.filter((read) => !records[read]);

  const proposals = (key: string, name: string, type: Prop_Type): Row => {
    const { props, votes, members } = records;
    const missing = lacking("props", "votes", "members");
    const counts: Record<Majority, number> = { for: 0, against: 0, open: 0 };
    if (props && votes && members) for (const prop of latestPerPaper(props, type, ids)) counts[tally(prop, votes, members).majority] += 1;
    return {
      key,
      name,
      empty: "no papers",
      missing,
      segments: (Object.keys(MAJORITY) as Majority[])
        .filter((majority) => counts[majority] > 0)
        .map((majority) => segment(name, majority, counts[majority], MAJORITY[majority].state, MAJORITY[majority].tone, papersPage)),
    };
  };

  const selected = records.runs && runSelection(records.runs, records.runId).run;
  const outcomes = (name: string): Segment[] => {
    const count = (outcome: RunPaper_Outcome) =>
      (selected?.papers ?? []).filter((paper) => paper.outcome === outcome && ids.has(paper.paperId)).length;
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
      missing: [],
      segments: records.papers.length > 0 ? [segment("In the topic", "all", records.papers.length, "in the topic", "progress", papersPage)] : [],
    },
    screen,
    eligible,
    { key: "run", name: RUN_ROW, note: selected?.name, empty: "no papers read", missing: lacking("runs"), segments: outcomes(RUN_ROW) },
  ];

  const newest = [...records.papers]
    .sort((a, b) => byRecorded(a, b) || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .slice(0, NEWEST)
    .map((paper) => ({ paperId: paper.id, isNew: since !== null && isNewer(paper.recorded, since) }));

  return { total: records.papers.length, rows, proposed: screen.segments.length + eligible.segments.length > 0, newest };
}
