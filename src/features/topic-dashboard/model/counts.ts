import { topicFlowStages, type TopicFlowStage } from "@/components/partials/topics/topicFlow";
import type { PaperRow } from "@/features/papers";
import { Prop_Type, type Member, type PropSigned, type Question, type Run, type VoteSigned } from "@metacensus/library-api";
import { pagesOf, type PageName } from "./pages";
import { counted, plural, shortDate } from "@metacensus/library-ui";
import { isNewer, timeOf, type Since } from "./since";
import { standingStatements, standingVotes, tally } from "./tally";

/** Everything the band and the count row read, each as the API served it. */
export type TopicRecords = {
  papers: readonly PaperRow[];
  props: readonly PropSigned[];
  votes: readonly VoteSigned[];
  runs: readonly Run[];
  questions: readonly Question[];
  members: readonly Member[];
};

/** One of the topic's reads. */
export type RecordKind = keyof TopicRecords;

/** What each read holds, as a reader names it. */
export const RECORD_NAMES: Record<RecordKind, string> = {
  papers: "papers",
  props: "propositions",
  votes: "votes",
  runs: "runs",
  questions: "evidence questions",
  members: "members",
};

/** The reads that have arrived; a count that needs one that has not is left out. */
export type Loaded = Partial<TopicRecords>;

/** What the reader's `since` is read from. */
export const SINCE_READS: readonly RecordKind[] = ["votes", "members"];

/** The reads whose records carry the dates the band and the activity draw on. */
export const DATED_READS: readonly RecordKind[] = ["papers", "props", "votes", "runs", "members"];

/** A count that links to the page holding what it counts. */
export type BandItem = { key: string; text: string; to: string };

export type Tile = {
  /** The page's name, as the topic's step bar shows it. */
  name: string;
  to: string;
  /** Null for a page that is a link only, and for one whose reads have not all arrived. */
  count: number | null;
  /** The reads the count waits on that have not arrived. */
  missing: readonly RecordKind[];
  /** What `count` counts. */
  unit: string;
  subline: string;
};

const standing = (props: readonly PropSigned[]) => props.filter((prop) => !prop.removal);

type PropKind = {
  /** The proposition as a noun, singular and plural. */
  one: string;
  many: string;
  /** The page that holds it, under the topic; null for a kind with no page of its own, which the band leaves out. */
  page: PageName | null;
};

/** Each kind of proposition in plain words, and the page that holds it. */
export const PROP_KINDS: Record<Exclude<Prop_Type, Prop_Type.Unspecified>, PropKind> = {
  [Prop_Type.Statement]: { one: "statement", many: "statements", page: "statements" },
  [Prop_Type.GuidelineStatement]: { one: "guideline statement", many: "guideline statements", page: "statements" },
  [Prop_Type.TopicQuestion]: { one: "topic question", many: "topic questions", page: null },
  [Prop_Type.TopicChange]: { one: "topic change", many: "topic changes", page: "details" },
  [Prop_Type.UserAdmit]: { one: "member admission", many: "member admissions", page: "contributors" },
  [Prop_Type.UserExpulse]: { one: "member expulsion", many: "member expulsions", page: "contributors" },
  [Prop_Type.PaperScreen]: { one: "paper screening", many: "paper screenings", page: "papers" },
  [Prop_Type.PaperEligible]: { one: "full-text eligibility assessment", many: "full-text eligibility assessments", page: "papers" },
  [Prop_Type.PaperExtractionComplete]: { one: "extraction completion", many: "extraction completions", page: "papers" },
  [Prop_Type.PaperIncludeMetaAnalysis]: { one: "meta-analysis inclusion", many: "meta-analysis inclusions", page: "papers" },
};

const propKind = (type: Prop_Type) => (type === Prop_Type.Unspecified ? undefined : PROP_KINDS[type]);

/** What is new since the reader last acted, one entry per kind of record; a kind with nothing new, or whose read has not arrived, is left out. */
export function bandItems(topicId: string, records: Loaded, since: Since, userId: string | undefined): BandItem[] {
  const pages = pagesOf(topicId);
  const items: BandItem[] = [];
  const add = (key: string, n: number, text: string, to: string) => n > 0 && items.push({ key, text, to });

  const papers = records.papers?.filter((paper) => isNewer(paper.recorded, since)).length ?? 0;
  add("papers", papers, `${counted(papers, "paper", "papers")} added`, pages.papers);

  const byKind = new Map<Prop_Type, number>();
  for (const prop of standing(records.props ?? [])) {
    const type = prop.content?.type;
    if (type && isNewer(prop.recorded, since)) byKind.set(type, (byKind.get(type) ?? 0) + 1);
  }
  for (const [type, n] of byKind) {
    const kind = propKind(type);
    if (kind?.page) add(`prop-${type}`, n, `${counted(n, kind.one, kind.many)} proposed`, pages[kind.page]);
  }

  const votes = standingVotes(records.votes ?? []).filter((vote) => vote.content?.userId !== userId && isNewer(vote.recorded, since)).length;
  add("votes", votes, `${counted(votes, "vote", "votes")} by others`, pages.statements);

  const runs = records.runs?.filter((run) => isNewer(run.recorded, since)).length ?? 0;
  add("runs", runs, `${counted(runs, "run", "runs")} recorded`, pages.extraction);

  const joined = records.members?.filter((member) => isNewer(member.joined, since)).length ?? 0;
  add("members", joined, `${counted(joined, "member", "members")} joined`, pages.contributors);

  return items;
}

type Counted = { reads: RecordKind[]; timestamps: (string | undefined)[]; unit: string; one: string; line?: string };

/** `+n since <date>` when something is new, else `latest <date>`, else that nothing is there yet; without `since`, the last two. */
function subline({ timestamps }: Counted, since: Since | null): string {
  const fresh = since ? timestamps.filter((timestamp) => isNewer(timestamp, since)).length : 0;
  if (since && fresh > 0) return `+${fresh} since ${shortDate(since.at)}`;
  const times = timestamps.map(timeOf).filter((time) => !Number.isNaN(time));
  return times.length > 0 ? `latest ${shortDate(new Date(Math.max(...times)))}` : "none yet";
}

/**
 * One tile per page of the topic's flow, then the contributors'. A page is matched to what it counts by its `href`, never
 * by its name, so a renamed step counts the same. The Workbench's tile is a link with no count; a step added without an entry here is a link too, and the test that every other step is counted fails.
 */
export function tiles(
  topicId: string,
  records: Loaded,
  since: Since | null,
  stages: readonly TopicFlowStage[] = topicFlowStages(topicId)
): Tile[] {
  const pages = pagesOf(topicId);
  const statements = standingStatements(records.props ?? []);
  const noMajority =
    records.votes && records.members ? statements.filter((statement) => tally(statement, records.votes!, records.members!).majority === "open").length : 0;

  const counted: Record<string, Counted | undefined> = {
    [pages.papers]: { reads: ["papers"], timestamps: (records.papers ?? []).map((paper) => paper.recorded), unit: "papers", one: "paper" },
    [pages.extraction]: { reads: ["runs"], timestamps: (records.runs ?? []).map((run) => run.recorded), unit: "runs", one: "run" },
    [pages.analysis]: { reads: ["questions"], timestamps: (records.questions ?? []).map((question) => question.recorded), unit: "evidence questions", one: "evidence question" },
    [pages.statements]: {
      reads: ["props", "votes", "members"],
      timestamps: statements.map((statement) => statement.recorded),
      unit: "statements",
      one: "statement",
      line: noMajority > 0 ? `${noMajority} with no majority yet` : undefined,
    },
    [pages.contributors]: { reads: ["members"], timestamps: (records.members ?? []).map((member) => member.joined), unit: "members", one: "member" },
  };

  const tile = (name: string, to: string): Tile => {
    if (to === pages.workbench) return { name, to, count: null, missing: [], unit: "", subline: "Open the workbench" };
    const source = counted[to];
    if (!source) return { name, to, count: null, missing: [], unit: "", subline: "" };
    const missing = source.reads.filter((read) => !records[read]);
    if (missing.length > 0) return { name, to, count: null, missing, unit: "", subline: "" };
    const n = source.timestamps.length;
    return { name, to, count: n, missing: [], unit: plural(n, source.one, source.unit), subline: source.line ?? subline(source, since) };
  };

  return [...stages.map((stage) => tile(stage.name, stage.href)), tile("Contributors", pages.contributors)];
}
