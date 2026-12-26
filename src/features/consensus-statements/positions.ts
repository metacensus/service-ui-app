import { Prop_Type, Vote_Position, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import type { ChoiceCards, Chip } from "@metacensus/library-ui";
import type { ComponentProps } from "react";
import { findVoteForUser } from "@/lib/entityId";
import type { Prop } from "../../../types/Prop";

/** A position a voter takes; `Unspecified` is the wire's zero value, never cast. */
export type Position = Exclude<Vote_Position, Vote_Position.Unspecified>;

type Choice = ComponentProps<typeof ChoiceCards<Position>>["options"][number] & {
  chip: NonNullable<ComponentProps<typeof Chip>["family"]>;
};

export const voteSubject = (type: Prop_Type) => {
  switch (type) {
    case Prop_Type.PaperScreen:
      return {
        noun: "the screening",
        supports: "The paper passes the screening.",
        opposes: "The paper does not pass the screening.",
      };
    case Prop_Type.PaperEligible:
      return {
        noun: "the eligibility assessment",
        supports: "The paper passes the eligibility assessment.",
        opposes: "The paper does not pass the eligibility assessment.",
      };
    case Prop_Type.TopicQuestion:
      return {
        noun: "the scientific question",
        supports: "The topic should answer this question.",
        opposes: "The topic should not answer it as written.",
      };
    default:
      return {
        noun: "the statement",
        supports: "The evidence supports the statement.",
        opposes: "The evidence does not support it as written.",
      };
  }
};

export const POSITIONS = [
  {
    value: Vote_Position.For,
    label: "For",
    description: voteSubject(Prop_Type.Statement).supports,
    tone: "positive",
    chip: "blue",
  },
  {
    value: Vote_Position.Against,
    label: "Against",
    description: voteSubject(Prop_Type.Statement).opposes,
    tone: "problem",
    chip: "red",
  },
  {
    value: Vote_Position.Abstain,
    label: "Abstain",
    description: "You cannot say, and your vote should not count either way.",
    tone: "neutral",
    chip: "grey",
  },
] as const satisfies readonly Choice[];

export const positionsFor = (type: Prop_Type) =>
  POSITIONS.map((choice) =>
    choice.value === Vote_Position.For
      ? { ...choice, description: voteSubject(type).supports }
      : choice.value === Vote_Position.Against
        ? { ...choice, description: voteSubject(type).opposes }
        : choice
  );

export const positionOf = (position: Vote_Position) =>
  POSITIONS.find((choice) => choice.value === position);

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
