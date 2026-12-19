import { ApiError, Prop_Type } from "@metacensus/library-api";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { signedWriteError } from "@/components/shared/SignedWrite";
import { propsQuery } from "@/hooks/useProps";
import { apiClient } from "@/lib/apiClient";
import { guidelineRequest, guidelinesOf, type GuidelineDraft } from "../model/guideline";
import { refusal } from "../model/refusal";

/** A topic's guideline statements, newest first; under the topic's props, so proposing any prop rereads them. */
export const guidelinesQuery = (topicId: string) =>
  queryOptions({
    queryKey: [...propsQuery(topicId).queryKey, Prop_Type.GuidelineStatement],
    queryFn: async () => guidelinesOf(await apiClient.listPropsSigned({ topicId, type: Prop_Type.GuidelineStatement })),
  });

export const useGuidelines = (topicId: string) => useQuery(guidelinesQuery(topicId));

export const proposeGuideline = (topicId: string, draft: GuidelineDraft) =>
  apiClient.createProp(guidelineRequest(topicId, draft));

export function useProposeGuideline(topicId: string, onDone: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: GuidelineDraft) => proposeGuideline(topicId, draft),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: propsQuery(topicId).queryKey });
      onDone();
    },
  });
}

/** Why a proposal failed: the server's refusal by its code, else the signing's words. */
export const proposeError = (error: unknown) =>
  error instanceof ApiError
    ? refusal(error, {
        unavailable: "Guideline statements are not available yet.",
        fallback: signedWriteError(error),
        notMember: "Only this topic's members can propose a guideline statement.",
        invalidContent:
          "A chosen question is no longer fully answered, or its methodology doesn't hold that level or strength. Reload and try again.",
        notFound: "This topic no longer exists.",
      })
    : signedWriteError(error);
