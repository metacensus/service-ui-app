import { Vote_Position, type Member, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { timeOf } from "./since";

/** `open` while neither side holds more than half of the counted votes. */
export type Majority = "for" | "against" | "open";

export type Tally = { for: number; against: number; abstain: number; majority: Majority };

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

/**
 * A prop's standing votes by position, and its majority, among those who were members when it was `recorded`. Each person
 * counts once, by their newest standing vote, and an abstention is counted in the denominator, so a majority is more than
 * half of everyone counted; a member whose `joined` is unknown counts.
 */
export function tally(prop: PropSigned, votes: readonly VoteSigned[], members: readonly Member[]): Tally {
  const recorded = timeOf(prop.recorded);
  const wasMember = (userId: string) => {
    const joined = timeOf(members.find((member) => member.id === userId)?.joined);
    return members.some((member) => member.id === userId) && !(joined > recorded);
  };
  const counted = standingVotes(votes).filter((vote) => vote.content?.propId === prop.id && wasMember(vote.content.userId));
  const count = (position: Vote_Position) => counted.filter((vote) => vote.content?.position === position).length;
  const result = { for: count(Vote_Position.For), against: count(Vote_Position.Against), abstain: count(Vote_Position.Abstain) };
  const half = counted.length / 2;
  const majority: Majority = result.for > half ? "for" : result.against > half ? "against" : "open";
  return { ...result, majority };
}
