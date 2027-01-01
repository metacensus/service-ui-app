import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "@/lib/apiClient";

/** The account a link names, its email masked; no session needed. A refusal is read once, never retried. */
export const previewQuery = (userId: string) =>
  queryOptions({
    queryKey: ["add-key", "preview", userId],
    queryFn: () => apiClient.unsigned.getUserPreview({ userId }),
    retry: false,
    staleTime: Infinity,
  });

/**
 * The request under the link's id. Its account reads it whole, and finds it absent until the new device posts to it;
 * any other reader, the new device among them, finds it absent until it is Approved. Each read is its own, never
 * retried: the poll is the retry.
 */
export const keyRequestQuery = (id: string) =>
  queryOptions({
    queryKey: ["add-key", "request", id],
    queryFn: () => apiClient.unsigned.getKeyRequest({ keyRequestId: id }),
    retry: false,
  });
