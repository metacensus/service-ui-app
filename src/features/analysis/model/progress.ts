import type { Answer, Methodology } from "@metacensus/library-api";
import { choicesOf, paperCriteria, paperDone } from "./review";

/** A question as its progress reads it: its papers, its methodology and the member's stored answers. */
export type Progress = { paperIds: readonly string[]; methodology: Methodology; answers: readonly Answer[] };

/** How many of a question's papers the member has answered whole. */
export const papersDone = ({ paperIds, methodology, answers }: Progress, userId: string): number => {
  const criteria = paperCriteria(methodology);
  const choices = choicesOf(answers, userId);
  return paperIds.filter((paperId) => paperDone(criteria, choices, paperId)).length;
};

/** The papers still to answer across the questions, by the member's stored answers. */
export const papersLeft = (questions: readonly Progress[], userId: string): number =>
  questions.reduce((left, q) => left + q.paperIds.length - papersDone(q, userId), 0);
