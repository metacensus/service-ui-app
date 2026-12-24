import type { Hold, Question } from "@metacensus/library-api";

export const hold = (userId: string, submitted?: string, held = true): Hold => ({
  topicId: "t1",
  questionId: "",
  userId,
  held,
  submitted,
});

export const question = (id: string, paperIds: string[], holders: Hold[]): Question => ({
  topicId: "t1",
  methodologyId: "m1",
  id,
  text: `Question ${id}?`,
  category: "Any",
  paperIds,
  holders,
});
