import { reviewKey, answersQuery, gradesQuery, questionGradesQuery, evidenceQuestionsQuery } from "../queries";
import {
  type Answer,
  type AnswerSetRequest,
  type Grade,
  type GradeSetRequest,
} from "@metacensus/library-api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";

/** One save of the walk: an answer, or the grade, which with `submit` submits the review. */
export type Save =
  | { answer: Omit<AnswerSetRequest, "topicId" | "questionId"> }
  | { grade: Omit<GradeSetRequest, "topicId" | "questionId"> };

/** The key every save of a question's walk shares. */
export const saveKey = (topicId: string, questionId: string) => reviewKey(topicId, "save", questionId);

/** Saves the caller's answers and grade one at a time, in order, so a submit
 *  never overtakes a save. A saved record replaces its cached one; a refusal
 *  rereads what the server holds. `onSettled` hears of every save. */
export function useSave(
  topicId: string,
  questionId: string,
  userId: string,
  onSettled: (save: Save, error: unknown) => void,
) {
  const client = useQueryClient();
  const answers = answersQuery(topicId, questionId, userId).queryKey;
  const grades = gradesQuery(topicId, questionId, userId).queryKey;
  return useMutation({
    mutationKey: saveKey(topicId, questionId),
    scope: { id: saveKey(topicId, questionId).join("/") },
    mutationFn: (save: Save): Promise<Answer | Grade> =>
      "answer" in save
        ? apiClient.unsigned.setAnswer({ topicId, questionId, ...save.answer })
        : apiClient.unsigned.setGrade({ topicId, questionId, ...save.grade }),
    onSuccess: (saved, save) => {
      if ("answer" in save) {
        const answer = saved as Answer;
        client.setQueryData(answers, (cached = []) => [
          ...cached.filter((a) => a.paperId !== answer.paperId || a.criterionId !== answer.criterionId),
          answer,
        ]);
      } else {
        client.setQueryData(grades, [saved as Grade]);
        // A submit changes who holds the question unsubmitted, and what every holder sees of it.
        if (save.grade.submit) {
          void client.invalidateQueries({ queryKey: evidenceQuestionsQuery(topicId).queryKey });
          void client.invalidateQueries({ queryKey: questionGradesQuery(topicId, questionId).queryKey });
        }
      }
    },
    onError: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: answers }),
        client.invalidateQueries({ queryKey: grades }),
      ]),
    onSettled: (_, error, save) => onSettled(save, error),
  });
}

export const SAVE_WORDS = {
  unavailable: "Saving reviews is not available yet.",
  fallback: "We couldn't save your answer. Try again.",
};
