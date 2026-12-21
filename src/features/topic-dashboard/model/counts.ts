import { topicFlowStages, type TopicFlowStage } from "@/components/partials/topics/topicFlow";
import type { PaperRow } from "@/features/papers";
import { Prop_Type, type Member, type PropSigned, type Question, type Run, type VoteSigned } from "@metacensus/library-api";
import { isNewer, shortDate, timeOf, type Since } from "./since";
import { standingVotes, tally } from "./tally";

/** Everything the band and the count row read, each as the API served it. */
export type TopicRecords = {
  papers: readonly PaperRow[];
  props: readonly PropSigned[];
  votes: readonly VoteSigned[];
  runs: readonly Run[];
  questions: readonly Question[];
  members: readonly Member[];
};

/** A count that links to the page holding what it counts. */
export type BandItem = { key: string; text: string; to: string };

export type Tile = {
  /** The page's name, as the topic's step bar shows it. */
  name: string;
  to: string;
  /** Null for a page that is a link only. */
  count: number | null;
  /** What `count` counts. */
  unit: string;
  subline: string;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const standing = (props: readonly PropSigned[]) => props.filter((prop) => !prop.removal);

const isStatement = (prop: PropSigned) =>
  prop.content?.type === Prop_Type.Statement || prop.content?.type === Prop_Type.GuidelineStatement;

type PropKind = {
  /** The proposition as a noun, singular and plural. */
  one: string;
  many: string;
  /** The page that holds it, under the topic; null for a kind with no page of its own, which the band leaves out. */
  page: string | null;
};

/** Each kind of proposition in plain words, and the page that holds it. */
export const PROP_KINDS: Record<Exclude<Prop_Type, Prop_Type.Unspecified>, PropKind> = {
  [Prop_Type.Statement]: { one: "statement", many: "statements", page: "topic-consensus-statements" },
  [Prop_Type.GuidelineStatement]: { one: "guideline statement", many: "guideline statements", page: "topic-consensus-statements" },
  [Prop_Type.TopicQuestion]: { one: "topic question", many: "topic questions", page: null },
  [Prop_Type.TopicChange]: { one: "topic change", many: "topic changes", page: "topic-details" },
  [Prop_Type.UserAdmit]: { one: "member admission", many: "member admissions", page: "topic-contributors" },
  [Prop_Type.UserExpulse]: { one: "member expulsion", many: "member expulsions", page: "topic-contributors" },
  [Prop_Type.PaperScreen]: { one: "paper screening", many: "paper screenings", page: "topic-papers" },
  [Prop_Type.PaperEligible]: { one: "full-text eligibility assessment", many: "full-text eligibility assessments", page: "topic-papers" },
  [Prop_Type.PaperExtractionComplete]: { one: "extraction completion", many: "extraction completions", page: "topic-papers" },
  [Prop_Type.PaperIncludeMetaAnalysis]: { one: "meta-analysis inclusion", many: "meta-analysis inclusions", page: "topic-papers" },
};

const propKind = (type: Prop_Type) => (type === Prop_Type.Unspecified ? undefined : PROP_KINDS[type]);

/** What is new since the reader last acted, one entry per kind of record; a kind with nothing new is left out. */
export function bandItems(topicId: string, records: TopicRecords, since: Since, userId: string | undefined): BandItem[] {
  const base = `/topics/${topicId}`;
  const items: BandItem[] = [];
  const add = (key: string, n: number, text: string, to: string) => n > 0 && items.push({ key, text, to });

  const papers = records.papers.filter((paper) => isNewer(paper.recorded, since)).length;
  add("papers", papers, `${plural(papers, "paper", "papers")} added`, `${base}/topic-papers`);

  const byKind = new Map<Prop_Type, number>();
  for (const prop of standing(records.props)) {
    const type = prop.content?.type;
    if (type && isNewer(prop.recorded, since)) byKind.set(type, (byKind.get(type) ?? 0) + 1);
  }
  for (const [type, n] of byKind) {
    const kind = propKind(type);
    if (kind?.page) add(`prop-${type}`, n, `${plural(n, kind.one, kind.many)} proposed`, `${base}/${kind.page}`);
  }

  const votes = standingVotes(records.votes).filter((vote) => vote.content?.userId !== userId && isNewer(vote.recorded, since)).length;
  add("votes", votes, `${plural(votes, "vote", "votes")} by others`, `${base}/topic-consensus-statements`);

  const runs = records.runs.filter((run) => isNewer(run.recorded, since)).length;
  add("runs", runs, `${plural(runs, "run", "runs")} recorded`, `${base}/topic-review/schema`);

  const joined = records.members.filter((member) => isNewer(member.joined, since)).length;
  add("members", joined, `${plural(joined, "member", "members")} joined`, `${base}/topic-contributors`);

  return items;
}

type Counted = { timestamps: (string | undefined)[]; unit: string; one: string; line?: string };

/** `+n since <date>` when something is new, else `latest <date>`, else that nothing is there yet. */
function subline({ timestamps }: Counted, since: Since): string {
  const fresh = timestamps.filter((timestamp) => isNewer(timestamp, since)).length;
  if (fresh > 0) return `+${fresh} since ${shortDate(since.at)}`;
  const times = timestamps.map(timeOf).filter((time) => !Number.isNaN(time));
  return times.length > 0 ? `latest ${shortDate(new Date(Math.max(...times)))}` : "none yet";
}

/**
 * One tile per page of the topic's flow, then the contributors'. A page is matched to what it counts by its `href`, never
 * by its name, so a renamed step counts the same. The Workbench's tile is a link with no count; a step added without an entry here is a link too, and the test that every other step is counted fails.
 */
export function tiles(topicId: string, records: TopicRecords, since: Since, stages: readonly TopicFlowStage[] = topicFlowStages(topicId)): Tile[] {
  const base = `/topics/${topicId}`;
  const statements = standing(records.props).filter(isStatement);
  const noMajority = statements.filter((statement) => tally(statement, records.votes, records.members).majority === "open").length;

  const counted: Record<string, Counted> = {
    [`${base}/topic-papers`]: { timestamps: records.papers.map((paper) => paper.recorded), unit: "papers", one: "paper" },
    [`${base}/topic-review/schema`]: { timestamps: records.runs.map((run) => run.recorded), unit: "runs", one: "run" },
    [`${base}/topic-analysis`]: { timestamps: records.questions.map((question) => question.recorded), unit: "evidence questions", one: "evidence question" },
    [`${base}/topic-consensus-statements`]: {
      timestamps: statements.map((statement) => statement.recorded),
      unit: "statements",
      one: "statement",
      line: noMajority > 0 ? `${noMajority} with no majority yet` : undefined,
    },
    [`${base}/topic-contributors`]: { timestamps: records.members.map((member) => member.joined), unit: "members", one: "member" },
  };

  const tile = (name: string, to: string): Tile => {
    if (to === `${base}/topic-workbench`) return { name, to, count: null, unit: "", subline: "Open the workbench" };
    const source = counted[to];
    if (!source) return { name, to, count: null, unit: "", subline: "" };
    const n = source.timestamps.length;
    return { name, to, count: n, unit: n === 1 ? source.one : source.unit, subline: source.line ?? subline(source, since) };
  };

  return [...stages.map((stage) => tile(stage.name, stage.href)), tile("Contributors", `${base}/topic-contributors`)];
}
