import { Prop_Type, type Member, type PropSigned, type Question, type VoteSigned } from "@metacensus/library-api";
import type { Prop } from "../../../../types/Prop";
import { timeOf } from "./since";
import { tally } from "./tally";

/** A statement and where its members' votes stand; the four counts add up to `members`. */
export type StatementRow = {
  statement: Prop;
  /** A guideline statement's level, as the API carries it; absent on any other statement. */
  level: string | undefined;
  /** The members who could vote on it: those who had joined by the time it was `recorded`. */
  members: number;
  for: number;
  against: number;
  abstain: number;
  notVoted: number;
};

const isStatement = (prop: PropSigned): prop is Prop =>
  !prop.removal && (prop.content?.type === Prop_Type.Statement || prop.content?.type === Prop_Type.GuidelineStatement);

const recordedAt = (prop: Prop) => (Number.isNaN(timeOf(prop.recorded)) ? -Infinity : timeOf(prop.recorded));

/** Newest first; a statement without a time comes last. */
const newestFirst = (a: Prop, b: Prop) => (recordedAt(a) === recordedAt(b) ? 0 : recordedAt(b) > recordedAt(a) ? 1 : -1);

/**
 * The topic's standing statements and guideline statements, newest first, each with its votes counted as `tally` counts
 * them over the members who could vote; a member with no standing vote is not voted.
 */
export function statementRows(props: readonly PropSigned[], votes: readonly VoteSigned[], members: readonly Member[]): StatementRow[] {
  return props
    .filter(isStatement)
    .sort(newestFirst)
    .map((statement) => {
      const recorded = timeOf(statement.recorded);
      const eligible = members.filter((member) => !(timeOf(member.joined) > recorded)).length;
      const { for: yes, against, abstain } = tally(statement, votes, members);
      return {
        statement,
        level: statement.content.type === Prop_Type.GuidelineStatement ? statement.content.guideline?.level : undefined,
        members: eligible,
        for: yes,
        against,
        abstain,
        notVoted: eligible - yes - against - abstain,
      };
    });
}

/** An evidence question as the dashboard lists it. */
export type QuestionRow = {
  id: string;
  text: string;
  /** The topic's own grouping word, shown and never matched. */
  category: string;
  papers: number;
  /** The members holding it, in the order they first held it; `submitted` once their review of it is in. */
  holders: { userId: string; submitted: boolean }[];
};

/** The topic's evidence questions in the topic's order, each with its paper count and the members holding it. */
export const questionRows = (questions: readonly Question[]): QuestionRow[] =>
  questions.map((question) => ({
    id: question.id,
    text: question.text,
    category: question.category,
    papers: question.paperIds.length,
    holders: question.holders.filter((hold) => hold.held).map((hold) => ({ userId: hold.userId, submitted: !!hold.submitted })),
  }));
