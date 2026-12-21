import { topicFlowStages } from "@/components/partials/topics/topicFlow";
import type { PaperRow } from "@/features/papers";
import { Prop_Type, type Member, type PropSigned, type Question, type Run, type VoteSigned } from "@metacensus/library-api";
import { isNewer, shortDate, timeOf, type Since } from "./since";
import { tally } from "./tally";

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

/** An enum value's name as lower-case words: `PaperScreen` reads "paper screen". */
const words = (value: string) => value.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** The page that holds each kind of proposition. */
function pageOfProp(type: Prop_Type, base: string) {
  switch (type) {
    case Prop_Type.Statement:
    case Prop_Type.GuidelineStatement:
      return `${base}/topic-consensus-statements`;
    case Prop_Type.UserAdmit:
    case Prop_Type.UserExpulse:
      return `${base}/topic-contributors`;
    case Prop_Type.TopicChange:
      return `${base}/topic-details`;
    case Prop_Type.TopicQuestion:
      return `${base}/topic-dashboard`;
    default:
      return `${base}/topic-papers`;
  }
}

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
    if (type && type !== Prop_Type.Unspecified && isNewer(prop.recorded, since)) byKind.set(type, (byKind.get(type) ?? 0) + 1);
  }
  for (const [type, n] of byKind) add(`prop-${type}`, n, `${plural(n, words(type), `${words(type)}s`)} made`, pageOfProp(type, base));

  const votes = records.votes.filter((vote) => !vote.removal && vote.content?.userId !== userId && isNewer(vote.recorded, since)).length;
  add("votes", votes, `${plural(votes, "vote", "votes")} by others`, `${base}/topic-consensus-statements`);

  const runs = records.runs.filter((run) => isNewer(run.recorded, since)).length;
  add("runs", runs, `${plural(runs, "run", "runs")} recorded`, `${base}/topic-review/schema`);

  const joined = records.members.filter((member) => isNewer(member.joined, since)).length;
  add("members", joined, `${plural(joined, "member", "members")} joined`, `${base}/topic-contributors`);

  return items;
}

type Counted = { timestamps: (string | undefined)[]; unit: string; one: string };

/** `+n since <date>` when something is new, else `latest <date>`, else that nothing is there yet. */
function subline({ timestamps }: Counted, since: Since): string {
  const fresh = timestamps.filter((timestamp) => isNewer(timestamp, since)).length;
  if (fresh > 0) return `+${fresh} since ${shortDate(since.at)}`;
  const times = timestamps.map(timeOf).filter((time) => !Number.isNaN(time));
  return times.length > 0 ? `latest ${shortDate(new Date(Math.max(...times)))}` : "none yet";
}

/** One tile per page of the topic's flow, then the contributors'; the Workbench's is a link with no count. */
export function tiles(topicId: string, records: TopicRecords, since: Since): Tile[] {
  const statements = standing(records.props).filter(isStatement);
  const noMajority = statements.filter((statement) => tally(statement, records.votes, records.members).majority === "open").length;

  const counted: Record<string, Counted & { line?: string }> = {
    Papers: { timestamps: records.papers.map((paper) => paper.recorded), unit: "papers", one: "paper" },
    Extraction: { timestamps: records.runs.map((run) => run.recorded), unit: "runs", one: "run" },
    Analysis: { timestamps: records.questions.map((question) => question.recorded), unit: "evidence questions", one: "evidence question" },
    Statements: {
      timestamps: statements.map((statement) => statement.recorded),
      unit: "statements",
      one: "statement",
      line: noMajority > 0 ? `${noMajority} with no majority yet` : undefined,
    },
  };
  const members: Counted = { timestamps: records.members.map((member) => member.joined), unit: "members", one: "member" };

  const tile = (name: string, to: string, source: (Counted & { line?: string }) | undefined): Tile =>
    source
      ? {
          name,
          to,
          count: source.timestamps.length,
          unit: source.timestamps.length === 1 ? source.one : source.unit,
          subline: source.line ?? subline(source, since),
        }
      : { name, to, count: null, unit: "", subline: "Open the workbench" };

  return [
    ...topicFlowStages(topicId).map((stage) => tile(stage.name, stage.href, counted[stage.name])),
    tile("Contributors", `/topics/${topicId}/topic-contributors`, members),
  ];
}
