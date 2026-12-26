import {
  type Answer,
  type AnswerSetRequest,
  type Grade,
  type GradeSetRequest,
} from "@metacensus/library-api";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { evidenceQuestionsQuery } from "../hooks/useEvidenceQuestions";
import type { QuestionData } from "../model/review";

// One query per record. The API serves no question data yet, so that read is
// the absence it would return: a route replaces its queryFn and nothing else.

const key = (topicId: string, ...rest: string[]) => ["evidence-review", topicId, ...rest];

export const walkQuestionQuery = (topicId: string, questionId: string) =>
  queryOptions({
    queryKey: key(topicId, "question", questionId),
    queryFn: () => apiClient.unsigned.getQuestion({ topicId, questionId }),
  });

/** A methodology version; a version is never edited. */
export const methodologyQuery = (methodologyId: string) =>
  queryOptions({
    queryKey: ["methodology", methodologyId],
    queryFn: () => apiClient.unsigned.getMethodology({ methodologyId }),
    staleTime: Infinity,
  });

/** The caller's answers to a question's criteria, on every paper and across them. */
export const answersQuery = (topicId: string, questionId: string, userId: string) =>
  queryOptions({
    queryKey: key(topicId, "answers", questionId, userId),
    queryFn: (): Promise<Answer[]> => apiClient.unsigned.listAnswers({ topicId, questionId, userId }),
  });

/** The caller's grades of a question: none, or their one. */
export const gradesQuery = (topicId: string, questionId: string, userId: string) =>
  queryOptions({
    queryKey: key(topicId, "grades", questionId, userId),
    queryFn: (): Promise<Grade[]> => apiClient.unsigned.listGrades({ topicId, questionId, userId }),
  });

/** Every holder's grade of a question. */
export const questionGradesQuery = (topicId: string, questionId: string) =>
  queryOptions({
    queryKey: key(topicId, "grades", questionId),
    queryFn: (): Promise<Grade[]> => apiClient.unsigned.listGrades({ topicId, questionId }),
  });

/** One save of the walk: an answer, or the grade, which with `submit` submits the review. */
export type Save =
  | { answer: Omit<AnswerSetRequest, "topicId" | "questionId"> }
  | { grade: Omit<GradeSetRequest, "topicId" | "questionId"> };

/** The key every save of a question's walk shares. */
export const saveKey = (topicId: string, questionId: string) => key(topicId, "save", questionId);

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

export const questionDataQuery = (topicId: string, questionId: string, paperId: string) =>
  queryOptions({
    queryKey: key(topicId, "data", questionId, paperId),
    queryFn: async (): Promise<QuestionData | null> => null, // https://github.com/metacensus/library-api/issues/198
  });

/** The paper's title, shown beneath its name; and its publication, whose files hold the paper's PDF. */
export type PaperHeading = { title: string; publicationId: string };

export const paperHeadingQuery = (topicId: string, paperId: string) =>
  queryOptions({
    queryKey: ["paper", topicId, paperId, "heading"],
    queryFn: async (): Promise<PaperHeading> => {
      const { publication } = await apiClient.unsigned.getPaper({ topicId, paperId });
      if (!publication) throw new Error("The paper has no publication.");
      return { publicationId: publication.id, title: publication.title };
    },
  });

export const SAVE_WORDS = {
  unavailable: "Saving reviews is not available yet.",
  fallback: "We couldn't save your answer. Try again.",
};
