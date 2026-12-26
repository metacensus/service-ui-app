import type { ExtractionTab } from "@/features/extraction";
import type { PaperRow } from "@/features/papers";
import { Prop_Type, type Member, type PropSigned, type Run, type VoteSigned } from "@metacensus/library-api";
import { pagesOf, type PageName } from "./pages";
import { counted } from "@metacensus/library-ui";
import { isNewer, type Since } from "./since";
import { standingVotes } from "./tally";

/** Everything the band and Activity read, each as the API served it. */
export type TopicRecords = {
  papers: readonly PaperRow[];
  props: readonly PropSigned[];
  votes: readonly VoteSigned[];
  runs: readonly Run[];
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
  [Prop_Type.TopicChange]: { one: "topic change", many: "topic changes", page: null },
  [Prop_Type.UserAdmit]: { one: "member admission", many: "member admissions", page: "members" },
  [Prop_Type.UserExpulse]: { one: "member expulsion", many: "member expulsions", page: "members" },
  [Prop_Type.PaperScreen]: { one: "paper screening", many: "paper screenings", page: "papers" },
  [Prop_Type.PaperEligible]: { one: "full-text eligibility assessment", many: "full-text eligibility assessments", page: "papers" },
  [Prop_Type.PaperExtractionComplete]: { one: "extraction completion", many: "extraction completions", page: "papers" },
  [Prop_Type.PaperIncludeMetaAnalysis]: { one: "meta-analysis inclusion", many: "meta-analysis inclusions", page: "papers" },
};

const propKind = (type: Prop_Type) => (type === Prop_Type.Unspecified ? undefined : PROP_KINDS[type]);

/** What is new since the reader last acted, one entry per kind of record; a kind with nothing new, or whose read has not arrived, is left out. */
export function bandItems(topicId: string, records: Loaded, since: Since, userId: string | undefined, extraction?: ExtractionTab): BandItem[] {
  const pages = pagesOf(topicId, extraction);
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
  add("members", joined, `${counted(joined, "member", "members")} joined`, pages.members);

  return items;
}
