import { type Question } from "@metacensus/library-api";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";

/** A topic's evidence questions, in the topic's order. */
export const evidenceQuestionsQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["evidence-questions", topicId],
    queryFn: (): Promise<Question[]> => apiClient.unsigned.listQuestions({ topicId }),
  });

export const useEvidenceQuestions = (topicId: string) => useQuery(evidenceQuestionsQuery(topicId));

export function useSetHold(topicId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ questionIds, held }: { questionIds: readonly string[]; held: boolean }) =>
      Promise.all(questionIds.map((questionId) => apiClient.unsigned.setHold({ topicId, questionId, held }))),
    onSettled: () => client.invalidateQueries({ queryKey: evidenceQuestionsQuery(topicId).queryKey }),
  });
}

/** Each question's hold set to held, every request settled; the ids whose request failed, with why. */
export async function claimEach(topicId: string, questionIds: readonly string[]): Promise<Map<string, unknown>> {
  const settled = await Promise.allSettled(
    questionIds.map((questionId) => apiClient.unsigned.setHold({ topicId, questionId, held: true })),
  );
  return new Map(settled.flatMap((s, i) => (s.status === "rejected" ? [[questionIds[i]!, s.reason] as const] : [])));
}

export function useClaimAll(topicId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (questionIds: readonly string[]) => claimEach(topicId, questionIds),
    onSettled: () => client.invalidateQueries({ queryKey: evidenceQuestionsQuery(topicId).queryKey }),
  });
}

export const HOLD_WORDS = {
  unavailable: "Claiming is not available yet.",
  fallback: "We couldn't save that. Try again.",
};
