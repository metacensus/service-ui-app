import { Prop_Type, Vote_Position, type Member, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import type { Prop } from "../../../../types/Prop";
import { timeOf } from "./since";

/** `open` while neither side holds more than half of the counted votes. */
export type Majority = "for" | "against" | "open";

export type Tally = {
  for: number;
  against: number;
  abstain: number;
  majority: Majority;
  /** How many members could vote: the count each position is out of. */
  eligible: number;
};

/** The rule `tally` counts by, as a page states it. */
export const MAJORITY_RULE =
  "Each member who had joined when it was proposed counts once, by the newest vote they have not withdrawn. A majority is more than half of the votes counted, abstentions included, on one side.";

/** Each person's newest standing vote on each prop, once; a withdrawn vote is not standing, so an earlier one by the same person stands again. */
export function standingVotes(votes: readonly VoteSigned[]): VoteSigned[] {
  const newest = new Map<string, VoteSigned>();
  for (const vote of votes) {
    const { propId, userId } = vote.content ?? {};
    if (vote.removal || !propId || !userId) continue;
    const key = JSON.stringify([propId, userId]);
    const held = newest.get(key);
    if (!held || timeOf(vote.recorded) >= timeOf(held.recorded)) newest.set(key, vote);
  }
  return [...newest.values()];
}

/** The topic's standing statements and guideline statements, in the order served. */
export const standingStatements = (props: readonly PropSigned[]): Prop[] =>
  props.filter(
    (prop): prop is Prop => !prop.removal && (prop.content?.type === Prop_Type.Statement || prop.content?.type === Prop_Type.GuidelineStatement)
  );

/** The members who could vote on `prop`: those who had joined by the time it was `recorded`; a member whose `joined` is unknown counts. */
export function membersAt(prop: PropSigned, members: readonly Member[]): Member[] {
  const recorded = timeOf(prop.recorded);
  return members.filter((member) => !(timeOf(member.joined) > recorded));
}

/** A prop's standing votes by position, and its majority, among those who were members when it was `recorded`; a member whose `joined` is unknown counts. The rule in words is `MAJORITY_RULE`. */
export function tally(prop: PropSigned, votes: readonly VoteSigned[], members: readonly Member[]): Tally {
  const voters = membersAt(prop, members);
  const eligible = new Set(voters.map((member) => member.id));
  const counted = standingVotes(votes).filter((vote) => vote.content?.propId === prop.id && eligible.has(vote.content.userId));
  const count = (position: Vote_Position) => counted.filter((vote) => vote.content?.position === position).length;
  const result = { for: count(Vote_Position.For), against: count(Vote_Position.Against), abstain: count(Vote_Position.Abstain) };
  const half = counted.length / 2;
  const majority: Majority = result.for > half ? "for" : result.against > half ? "against" : "open";
  return { ...result, majority, eligible: voters.length };
}
