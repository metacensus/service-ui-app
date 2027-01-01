import { useSelf } from "@/hooks/useGetUserId";
import { withheldPapers } from "../model/evidenceQuestion";
import { useEvidenceQuestions } from "./useEvidenceQuestions";

/** The papers withheld from the caller, each with the open questions that withhold it. */
export function useWithheld(topicId: string) {
  const questions = useEvidenceQuestions(topicId);
  const self = useSelf();
  const error = questions.error ?? self.error;
  return {
    withheld: questions.data && self.data ? withheldPapers(questions.data, self.data.id) : undefined,
    isPending: !error && (questions.isPending || self.isPending),
    isFetching: questions.isFetching || self.isFetching,
    error,
    retry: () => {
      if (questions.error) void questions.refetch();
      if (self.error) void self.refetch();
    },
  };
}
