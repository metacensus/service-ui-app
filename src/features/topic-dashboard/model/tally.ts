import { Vote_Position, type Member, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { timeOf } from "./since";

/** `open` while neither side holds more than half of the counted votes. */
export type Majority = "for" | "against" | "open";

export type Tally = { for: number; against: number; abstain: number; majority: Majority };

/**
 * A prop's standing votes by position, and its majority, among those who were members when it was `recorded`. A person's
 * newest standing vote counts; a member whose `joined` is unknown counts.
 */
export function tally(prop: PropSigned, votes: readonly VoteSigned[], members: readonly Member[]): Tally {
  const recorded = timeOf(prop.recorded);
  const wasMember = (userId: string) => {
    const joined = timeOf(members.find((member) => member.id === userId)?.joined);
    return members.some((member) => member.id === userId) && !(joined > recorded);
  };
  const newest = new Map<string, VoteSigned>();
  for (const vote of votes) {
    const userId = vote.content?.userId;
    if (vote.removal || vote.content?.propId !== prop.id || !userId || !wasMember(userId)) continue;
    const held = newest.get(userId);
    if (!held || timeOf(vote.recorded) >= timeOf(held.recorded)) newest.set(userId, vote);
  }
  const counted = [...newest.values()];
  const count = (position: Vote_Position) => counted.filter((vote) => vote.content?.position === position).length;
  const result = { for: count(Vote_Position.For), against: count(Vote_Position.Against), abstain: count(Vote_Position.Abstain) };
  const half = counted.length / 2;
  const majority: Majority = result.for > half ? "for" : result.against > half ? "against" : "open";
  return { ...result, majority };
}
