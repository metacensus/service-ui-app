import { ApiError, type Member, type PropSigned, Prop_Type, Vote_Position, type VoteSigned } from "@metacensus/library-api";
import { type Majority, tally } from "@/features/topic-dashboard/model/tally";
import type { Prop } from "../../../../types/Prop";

/** The screening props, in the order a paper passes them. */
export const SCREENINGS = [
  {
    type: Prop_Type.PaperScreen,
    label: "Title and abstract",
    motion: (name: string) => `${name} meets the topic's criteria on its title and abstract.`,
  },
  {
    type: Prop_Type.PaperEligible,
    label: "Full text",
    motion: (name: string) => `${name} meets the topic's eligibility criteria on its full text.`,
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

/** What a screening's majority is, a tally and not a decision: "passing" holds while more than half of those counted vote For. */
const STATES: Record<Majority, string> = { for: "passing", against: "failing", open: "open" };

/** The facet value of a paper nothing is proposed on. */
export const NOT_PROPOSED = "Not proposed";

const stateOf = (screening: (typeof SCREENINGS)[number], majority: Majority) => `${screening.label}: ${STATES[majority]}`;

/** Every state a paper's Screening column takes, in the order a paper moves through them. */
export const OUTCOME_STATES = [
  NOT_PROPOSED,
  ...SCREENINGS.flatMap((screening) => (Object.keys(STATES) as Majority[]).map((majority) => stateOf(screening, majority))),
];

export type ScreeningOutcome = {
  /** One of `OUTCOME_STATES`. */
  state: string;
  /** The state with its For–Against counts, as the list shows it. */
  line: string;
};

/** Where a paper's screening stands: its latest proposal's stage and the majority of those who were members when it was made. */
export function outcomeOf(prop: Prop | undefined, votes: readonly VoteSigned[], members: readonly Member[]): ScreeningOutcome {
  const screening = prop && screeningOf(prop.content.type);
  if (!prop || !screening) return { state: NOT_PROPOSED, line: NOT_PROPOSED };
  const counted = tally(prop, votes, members);
  const state = stateOf(screening, counted.majority);
  return { state, line: `${state} (${counted.for}–${counted.against})` };
}

/** The screening a paper's next proposal is of: the stage after the latest of its stages that is passing, the first when none is. */
export function nextScreening(props: readonly PropSigned[], votes: readonly VoteSigned[], members: readonly Member[]): ScreeningType {
  const passing = SCREENINGS.map((screening) => {
    const latest = latestScreening(props.filter((prop) => prop.content?.type === screening.type));
    return !!latest && tally(latest, votes, members).majority === "for";
  });
  const reached = passing.lastIndexOf(true);
  return SCREENINGS[Math.min(reached + 1, SCREENINGS.length - 1)].type;
}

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


/**
 * The papers whose latest screening the user has not voted on, in the order the papers list shows its
 * papers by default: added last first, the id breaking a tie. A paper stays until the user votes,
 * whatever the majority.
 */
export function papersWaitingOn<Row extends { id: string; recorded?: string }>(
  rows: readonly Row[],
  screenings: readonly PropSigned[],
  votes: readonly VoteSigned[],
  userId: string | undefined
): Row[] {
  if (!userId) return [];
  const propsOf = byPaper(screenings);
  const voted = new Set(votes.filter((vote) => vote.content?.userId === userId).map((vote) => vote.content!.propId));
  return rows
    .filter((row) => {
      const latest = latestScreening(propsOf.get(row.id) ?? []);
      return !!latest && !voted.has(latest.id);
    })
    .sort((a, b) => (b.recorded ?? "").localeCompare(a.recorded ?? "") || a.id.localeCompare(b.id));
}
