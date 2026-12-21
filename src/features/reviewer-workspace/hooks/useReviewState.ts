"use client";

import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { judgmentsQuery, useCreateJudgment } from "@/features/extraction";
import { useGetUserId } from "@/hooks/useGetUserId";
import { createLocalReviewerPersistence } from "../data/persistence";
import { readOnlyReason } from "../model/reviewTaskPage";
import type { NewReviewComment, ReviewerPersistenceAdapter } from "../types";
import { useMemberName } from "./useMemberName";
import { useReviewerIdentity } from "./useReviewerIdentity";
import { reviewerWorkspaceQueryKeys } from "./useRunSnapshot";

function requireAdapter(
  adapter: ReviewerPersistenceAdapter | null
): ReviewerPersistenceAdapter {
  if (!adapter) throw new Error("No reviewer persistence adapter available.");
  return adapter;
}

/** The run's judgments, which decide its review tasks, and the comments this browser keeps on them. */
export function useReviewState(topicId: string, runId: string | null) {
  const queryClient = useQueryClient();
  const member = useReviewerIdentity();
  const { userId } = useGetUserId();
  const enabled = runId !== null;
  const queryRunId = runId ?? "unresolved";

  const adapter = useMemo(
    () => (runId ? createLocalReviewerPersistence(topicId, runId) : null),
    [topicId, runId]
  );

  const storageModeKey = [
    "reviewer-workspace",
    queryRunId,
    "review-state",
    topicId,
    "storage-mode",
  ] as const;

  const storageModeQuery = useQuery({
    queryKey: storageModeKey,
    queryFn: () => requireAdapter(adapter).getStorageMode(),
    enabled,
  });

  const judgments = useQuery({ ...judgmentsQuery(topicId, queryRunId), enabled });
  const createJudgment = useCreateJudgment(topicId, queryRunId);

  const commentsQuery = useQuery({
    queryKey: reviewerWorkspaceQueryKeys.comments(queryRunId, topicId),
    queryFn: () => requireAdapter(adapter).listComments(queryRunId),
    enabled,
  });

  const addCommentMutation = useMutation({
    mutationFn: (comment: NewReviewComment) =>
      requireAdapter(adapter).addComment(comment),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: reviewerWorkspaceQueryKeys.comments(queryRunId, topicId),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: storageModeKey }),
  });

  const nameOf = useMemberName(topicId);
  const readOnly = readOnlyReason(judgments.error);
  return {
    judgments: judgments.data ?? [],
    /** Pending until the judgments are read; failed only where the review can't be shown read-only. */
    judgmentsStatus: { isPending: enabled && judgments.isPending, isError: judgments.isError && !judgments.data && !readOnly },
    /** Why no member decides here, shown in place of the controls; null where they can. */
    readOnly,
    /** The signed-in member, whose decisions the task page shows as theirs. */
    userId,
    decide: createJudgment.mutateAsync,
    /** A member's name, by user id; the id until the members are read. */
    nameOf,
    comments: commentsQuery.data ?? [],
    reviewerName: member,
    storageMode: storageModeQuery.data ?? "persistent",
    addComment: addCommentMutation.mutateAsync,
  };
}
