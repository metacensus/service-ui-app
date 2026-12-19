import { ApiError, type PropSigned, Prop_Type, Vote_Position, type VoteSigned } from "@metacensus/library-api";
import type { Prop } from "../../../../types/Prop";

/** The screening props, in the order a paper passes them. */
export const SCREENINGS = [
  {
    type: Prop_Type.PaperScreen,
    label: "Title and abstract",
    motion: (title: string) => `"${title}" meets the topic's criteria on its title and abstract.`,
  },
  {
    type: Prop_Type.PaperEligible,
    label: "Full text",
    motion: (title: string) => `"${title}" meets the topic's eligibility criteria on its full text.`,
  },
] as const;

export type ScreeningType = (typeof SCREENINGS)[number]["type"];

export const screeningOf = (type: Prop_Type) => SCREENINGS.find((screening) => screening.type === type);

/** A paper's latest screening prop, by when it was recorded, the later listed of a tie, or none. */
export const latestScreening = (props: readonly PropSigned[]): Prop | undefined =>
  props
    .filter((prop): prop is Prop => !!prop.content && !!screeningOf(prop.content.type))
    .reduce<Prop | undefined>(
      (latest, prop) => (!latest || (prop.recorded ?? "") >= (latest.recorded ?? "") ? prop : latest),
      undefined
    );

const lineOf = (screening?: (typeof SCREENINGS)[number]): string =>
  screening ? `${screening.label} proposed` : "No screening proposed";

export const proposalLine = (prop: Prop | undefined): string => lineOf(prop && screeningOf(prop.content.type));

export const PROPOSAL_LINES = [lineOf(), ...SCREENINGS.map(lineOf)];

/**
 * Props by the paper their subject names. The server stores a subject
 * unchecked, so a reader looks a paper up by its own id, and a subject naming
 * any other paper reaches nothing.
 */
export const byPaper = (props: readonly PropSigned[]): Map<string, PropSigned[]> => {
  const papers = new Map<string, PropSigned[]>();
  for (const prop of props) {
    const paperId = prop.content?.subject?.paperId;
    if (paperId) papers.set(paperId, [...(papers.get(paperId) ?? []), prop]);
  }
  return papers;
};

/** A prop's votes, each position taken counted: "2 for · 1 abstain", or "no votes". */
export const tallyLine = (votes: readonly VoteSigned[], propId: string): string => {
  const of = votes.filter((vote) => vote.content?.propId === propId);
  const taken = [Vote_Position.For, Vote_Position.Against, Vote_Position.Abstain].flatMap((position) => {
    const count = of.filter((vote) => vote.content?.position === position).length;
    return count ? [`${count} ${position.toLowerCase()}`] : [];
  });
  return taken.length ? taken.join(" · ") : "no votes";
};

/** Why a screening was not proposed: a 422 means its subject is not one of the topic's papers. */
export const screeningRefusal = (error: unknown): string | undefined =>
  error instanceof ApiError && error.status === 422 ? "This paper isn't part of this topic." : undefined;

