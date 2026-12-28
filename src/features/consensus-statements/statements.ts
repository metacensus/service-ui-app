import { Prop_Type, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { findVoteForUser } from "@/lib/entityId";
import type { Prop } from "../../../types/Prop";

/** The topic's statements and guideline statements, newest first. */
export const statementsOf = (props: readonly PropSigned[]) =>
  props
    .filter(
      (prop): prop is Prop =>
        prop.content?.type === Prop_Type.Statement || prop.content?.type === Prop_Type.GuidelineStatement
    )
    .sort(
      (a, b) =>
        new Date(b.recorded ?? 0).getTime() - new Date(a.recorded ?? 0).getTime()
    );

/** Whether a card is a guideline statement, which decides its kind and its detail. */
export const isGuideline = (statement: Prop) => statement.content.type === Prop_Type.GuidelineStatement;

/** The kind a statement card names. */
export const kindOf = (statement: Prop) => (isGuideline(statement) ? "Guideline statement" : "Statement");

/**
 * The statements split by whether `userId` has voted on them, each newest first.
 * Until the votes are read, nothing is known to wait or to be voted.
 */
export const sectionsOf = (
  statements: readonly Prop[],
  votes: readonly VoteSigned[] | undefined,
  userId: string | undefined
) => {
  if (!votes) return undefined;
  const voted = (statement: Prop) => !!findVoteForUser(votesOfProp(votes, statement.id), userId);
  return {
    waiting: statements.filter((statement) => !voted(statement)),
    voted: statements.filter(voted),
  };
};

/** One prop's votes out of a topic's. */
export const votesOfProp = (votes: readonly VoteSigned[], propId: string) =>
  votes.filter((vote) => vote.content?.propId === propId);

/** The statement to focus once `castId` is voted on: the next waiting one, else the first other, else the cast one itself. */
export const nextWaiting = (waiting: readonly string[], castId: string) => {
  const at = waiting.indexOf(castId);
  return (at >= 0 ? waiting[at + 1] : undefined) ?? waiting.find((id) => id !== castId) ?? castId;
};
