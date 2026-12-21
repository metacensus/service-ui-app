import type { PaperRow } from "@/features/papers";
import { Prop_Type, Vote_Position, type Member, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { timeOf } from "./since";
import { membersAt, standingVotes } from "./tally";

/** A member and the `recorded` of their latest act among the dashboard's reads; `lastActed` is absent for a member who has none. */
export type MemberRow = { id: string; joined?: string; lastActed?: string };

/**
 * Each member with their latest act: the newest `recorded` among the papers they added and the standing props and votes
 * they made. A record with no timestamp is not an act in time. The rows run newest act first, then members with none,
 * earliest joined first.
 */
export function memberRows(
  members: readonly Member[],
  papers: readonly PaperRow[],
  props: readonly PropSigned[],
  votes: readonly VoteSigned[]
): MemberRow[] {
  const latest = new Map<string, string>();
  const note = (userId: string | undefined, recorded: string | undefined) => {
    if (!userId || Number.isNaN(timeOf(recorded))) return;
    const held = latest.get(userId);
    if (held === undefined || timeOf(recorded) > timeOf(held)) latest.set(userId, recorded!);
  };
  for (const paper of papers) note(paper.authorId, paper.recorded);
  for (const prop of props) if (!prop.removal) note(prop.authorId, prop.recorded);
  for (const vote of votes) if (!vote.removal) note(vote.content?.userId, vote.recorded);

  const rows = members.map((member): MemberRow => ({ id: member.id, joined: member.joined, lastActed: latest.get(member.id) }));
  return rows.sort((a, b) => {
    if (a.lastActed && b.lastActed) return timeOf(b.lastActed) - timeOf(a.lastActed);
    if (a.lastActed || b.lastActed) return a.lastActed ? -1 : 1;
    return timeOf(a.joined) - timeOf(b.joined) || 0;
  });
}

/** A person with an open ask to join, and how many members' votes are for it. */
export type Asking = { userId: string; asked: PropSigned; for: number };

/**
 * The people with a standing `UserAdmit` prop who are not yet members, newest ask first. One person asking more than once
 * is one entry led by their newest ask; the members voting for any of their asks count once each.
 */
export function askingToJoin(props: readonly PropSigned[], votes: readonly VoteSigned[], members: readonly Member[]): Asking[] {
  const joined = new Set(members.map((member) => member.id));
  const asks = new Map<string, PropSigned[]>();
  for (const prop of props) {
    const userId = prop.content?.target?.userId;
    if (prop.removal || prop.content?.type !== Prop_Type.UserAdmit || !userId || joined.has(userId)) continue;
    asks.set(userId, [...(asks.get(userId) ?? []), prop]);
  }
  const standing = standingVotes(votes);
  const supporters = (own: readonly PropSigned[]) => {
    const voters = new Set<string>();
    for (const ask of own) {
      const eligible = new Set(membersAt(ask, members).map((member) => member.id));
      for (const vote of standing)
        if (vote.content?.propId === ask.id && vote.content.position === Vote_Position.For && eligible.has(vote.content.userId)) voters.add(vote.content.userId);
    }
    return voters.size;
  };
  return [...asks]
    .map(([userId, own]) => ({
      userId,
      asked: own.reduce((newest, prop) => (timeOf(prop.recorded) >= timeOf(newest.recorded) ? prop : newest)),
      for: supporters(own),
    }))
    .sort((a, b) => timeOf(b.asked.recorded) - timeOf(a.asked.recorded));
}
