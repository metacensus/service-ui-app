import type { Answer, Grade, Question } from "@metacensus/library-api";
import { Prop_Type } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import { propsQuery } from "@/hooks/queries";
import { apiClient } from "@/lib/apiClient";
import { guidelinesOf } from "./model/guideline";
import type { QuestionData } from "./model/review";

// One query per record. The API serves no question data yet, so that read is
// the absence it would return: a route replaces its queryFn and nothing else.
export const reviewKey = (topicId: string, ...rest: string[]) => ["evidence-review", topicId, ...rest];

export const walkQuestionQuery = (topicId: string, questionId: string) =>
  queryOptions({
    queryKey: reviewKey(topicId, "question", questionId),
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
    queryKey: reviewKey(topicId, "answers", questionId, userId),
    queryFn: (): Promise<Answer[]> => apiClient.unsigned.listAnswers({ topicId, questionId, userId }),
  });

/** The caller's grades of a question: none, or their one. */
export const gradesQuery = (topicId: string, questionId: string, userId: string) =>
  queryOptions({
    queryKey: reviewKey(topicId, "grades", questionId, userId),
    queryFn: (): Promise<Grade[]> => apiClient.unsigned.listGrades({ topicId, questionId, userId }),
  });

/** Every holder's grade of a question. */
export const questionGradesQuery = (topicId: string, questionId: string) =>
  queryOptions({
    queryKey: reviewKey(topicId, "grades", questionId),
    queryFn: (): Promise<Grade[]> => apiClient.unsigned.listGrades({ topicId, questionId }),
  });

export const questionDataQuery = (topicId: string, questionId: string, paperId: string) =>
  queryOptions({
    queryKey: reviewKey(topicId, "data", questionId, paperId),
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

/** A topic's evidence questions, in the topic's order. */
export const evidenceQuestionsQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["evidence-questions", topicId],
    queryFn: (): Promise<Question[]> => apiClient.unsigned.listQuestions({ topicId }),
  });

/** A topic's guideline statements, newest first; under the topic's props, so proposing any prop rereads them. */
export const guidelinesQuery = (topicId: string) =>
  queryOptions({
    queryKey: [...propsQuery(topicId).queryKey, Prop_Type.GuidelineStatement],
    queryFn: async () => guidelinesOf(await apiClient.listPropsSigned({ topicId, type: Prop_Type.GuidelineStatement })),
  });
