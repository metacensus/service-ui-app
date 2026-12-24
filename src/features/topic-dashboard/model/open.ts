import { byPaper, screeningOf, type PaperRow } from "@/features/papers";
import {
  Prop_Type,
  type PropSigned,
  type VoteSigned,
} from "@metacensus/library-api";
import type { ReviewProgress } from "./index";
import { pagesOf } from "./pages";
import { standingStatements } from "./tally";
import { plural } from "@metacensus/library-ui";

/** One thing a line counts. A `paperId` leads the entry with that paper's short cite; `label` is what is asked of it, or the record's own text. */
export type OpenEntry = {
  key: string;
  label: string;
  paperId?: string;
  to: string;
};

/** What waits on the reader, as a count of `unit` that leads to `page`, and the entries it counts. */
export type OpenLine = {
  key: LineKey;
  count: number;
  /** What `count` counts, as a phrase that follows the number. */
  unit: string;
  /** The name of the page where it is done. */
  page: string;
  to: string;
  entries: OpenEntry[];
};

export type OpenRecords = {
  props: readonly PropSigned[];
  /** The reader's own votes. */
  myVotes: readonly VoteSigned[];
  papers: readonly PaperRow[];
  /** The screening props, each naming its paper. */
  screening: readonly PropSigned[];
  /** The selected run's review progress; null with no run, or while it is unread. */
  review: ReviewProgress | null;
};

/** What each line is built from, so a line whose reads have not arrived is left out, and one whose read failed can say so. */
export const LINE_NEEDS = {
  unscreened: ["papers", "screening"],
  screening: ["papers", "screening", "myVotes"],
  statements: ["props", "myVotes"],
  members: ["props", "myVotes"],
  review: ["review"],
} as const satisfies Record<string, readonly (keyof OpenRecords)[]>;

export type LineKey = keyof typeof LINE_NEEDS;

/** Each line as a noun phrase, for saying it could not be read. */
export const LINE_NAMES: Record<LineKey, string> = {
  unscreened: "the papers with no screening proposed",
  screening: "the screening proposals without your vote",
  statements: "the statements without your vote",
  members: "the admissions and expulsions without your vote",
  review: "the review items no member has judged",
};

/** The reader's open items in the topic, in the order they are done; a line with nothing open, or whose reads have not all arrived, is left out. */
export function openLines(topicId: string, records: Partial<OpenRecords>): OpenLine[] {
  const { props = [], myVotes = [], papers = [], screening = [], review = null } = records;
  const pages = pagesOf(topicId);
  const voted = new Set(
    myVotes.filter((vote) => !vote.removal).map((vote) => vote.content?.propId),
  );
  const awaiting = (prop: PropSigned) => !prop.removal && !voted.has(prop.id);
  const propsOf = (...types: Prop_Type[]) =>
    props.filter(
      (prop) =>
        !prop.removal && prop.content && types.includes(prop.content.type),
    );

  const screenings = byPaper(screening.filter((prop) => !prop.removal));
  const unscreened = papers.filter((paper) => !screenings.has(paper.id));
  const paperPage = pages.papers;
  const toVote = papers.flatMap((paper) =>
    (screenings.get(paper.id) ?? [])
      .filter(awaiting)
      .flatMap((prop): OpenEntry[] => {
        const screened = prop.content && screeningOf(prop.content.type);
        return screened
          ? [
              {
                key: prop.id,
                label: `${screened.label}:`,
                paperId: paper.id,
                to: pages.paper(paper.id),
              },
            ]
          : [];
      }),
  );

  const asEntry =
    (to: string, untitled: string) =>
    (prop: PropSigned): OpenEntry => ({
      key: prop.id,
      label: prop.content?.description || untitled,
      to,
    });
  const statements = standingStatements(props).filter(awaiting);
  const members = propsOf(Prop_Type.UserAdmit, Prop_Type.UserExpulse).filter(
    awaiting,
  );

  const reviewPage = pages.review;
  const unjudged = (progress: { judged: number; total: number }) =>
    progress.total - progress.judged;
  const reviewEntries: OpenEntry[] = review
    ? [
        ...review.papers
          .filter(({ overall }) => unjudged(overall) > 0)
          .map(({ paperId, overall }) => ({
            key: paperId,
            label: `${unjudged(overall)} of ${overall.total} unjudged in`,
            paperId,
            to: reviewPage,
          })),
        ...(unjudged(review.runWide) > 0
          ? [
              {
                key: "run-wide",
                label: `${unjudged(review.runWide)} of ${review.runWide.total} spanning papers unjudged`,
                to: reviewPage,
              },
            ]
          : []),
      ]
    : [];
  const unjudgedItems = review
    ? review.papers.reduce((sum, { overall }) => sum + unjudged(overall), 0) +
      unjudged(review.runWide)
    : 0;

  const lines: OpenLine[] = [
    {
      key: "unscreened",
      count: unscreened.length,
      unit: `${plural(unscreened.length, "paper has", "papers have")} no screening proposed`,
      page: "Papers",
      to: paperPage,
      entries: unscreened.map((paper) => ({
        key: paper.id,
        label: "",
        paperId: paper.id,
        to: pages.paper(paper.id),
      })),
    },
    {
      key: "screening",
      count: toVote.length,
      unit: `screening ${plural(toVote.length, "proposal", "proposals")} without your vote`,
      page: "Papers",
      to: paperPage,
      entries: toVote,
    },
    {
      key: "statements",
      count: statements.length,
      unit: `${plural(statements.length, "statement", "statements")} without your vote`,
      page: "Statements",
      to: pages.statements,
      entries: statements.map(asEntry(pages.statements, "Statement with no text")),
    },
    {
      key: "members",
      count: members.length,
      unit: `${plural(members.length, "admission or expulsion", "admissions and expulsions")} without your vote`,
      page: "Contributors",
      to: pages.contributors,
      entries: members.map(asEntry(pages.contributors, "Proposal with no text")),
    },
    {
      key: "review",
      count: unjudgedItems,
      unit: `review ${plural(unjudgedItems, "item", "items")} no member has judged`,
      page: "Review",
      to: reviewPage,
      entries: reviewEntries,
    },
  ];
  return lines.filter((line) => line.count > 0 && LINE_NEEDS[line.key].every((read) => records[read] !== undefined));
}
