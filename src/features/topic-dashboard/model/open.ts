import { byPaper, screeningOf, type PaperRow } from "@/features/papers";
import {
  Prop_Type,
  type PropSigned,
  type VoteSigned,
} from "@metacensus/library-api";
import type { ExtractionSummary } from "./index";

/** One thing a line counts. A `paperId` leads the entry with that paper's short cite; `label` is what is asked of it, or the record's own text. */
export type OpenEntry = {
  key: string;
  label: string;
  paperId?: string;
  to: string;
};

/** What waits on the reader, as a count of `unit` that leads to `page`, and the entries it counts. */
export type OpenLine = {
  key: string;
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
  /** The latest run's review progress; null with no run, or until it is read. */
  review: ExtractionSummary | null;
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** The reader's open items in the topic, in the order they are done; a line with nothing open is left out. */
export function openLines(
  topicId: string,
  { props, myVotes, papers, screening, review }: OpenRecords,
): OpenLine[] {
  const base = `/topics/${topicId}`;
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
  const paperPage = `${base}/topic-papers`;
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
                to: `${paperPage}/${paper.id}`,
              },
            ]
          : [];
      }),
  );

  const asEntry =
    (to: string) =>
    (prop: PropSigned): OpenEntry => ({
      key: prop.id,
      label: prop.content?.description ?? "",
      to,
    });
  const statements = propsOf(
    Prop_Type.Statement,
    Prop_Type.GuidelineStatement,
  ).filter(awaiting);
  const members = propsOf(Prop_Type.UserAdmit, Prop_Type.UserExpulse).filter(
    awaiting,
  );

  const reviewPage = `${base}/topic-review`;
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
        to: `${paperPage}/${paper.id}`,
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
      to: `${base}/topic-consensus-statements`,
      entries: statements.map(asEntry(`${base}/topic-consensus-statements`)),
    },
    {
      key: "members",
      count: members.length,
      unit: `${plural(members.length, "admission or expulsion", "admissions and expulsions")} without your vote`,
      page: "Contributors",
      to: `${base}/topic-contributors`,
      entries: members.map(asEntry(`${base}/topic-contributors`)),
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
  return lines.filter((line) => line.count > 0);
}
