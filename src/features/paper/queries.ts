import { apiClient, is4xx, isUnserved } from "@/lib/apiClient";
import { queryOptions } from "@tanstack/react-query";


/** The paper with the publication its route answers it with. */
export const paperQuery = (topicId: string, paperId: string) =>
  queryOptions({
    queryKey: ["paper", topicId, paperId],
    queryFn: () => apiClient.unsigned.getPaper({ topicId, paperId }),
  });

export const versionsQuery = (publicationId: string) =>
  queryOptions({
    queryKey: ["publication-versions", publicationId],
    queryFn: () => apiClient.unsigned.listPublicationVersions({ publicationId }),
  });

export const filesQuery = (publicationId: string) =>
  queryOptions({
    queryKey: ["publication-files", publicationId],
    queryFn: () => apiClient.unsigned.listPublicationFiles({ publicationId }),
    // As the app's default, and an unavailable route is not retried either.
    retry: (count, error) => !is4xx(error) && !isUnserved(error) && count < 2,
  });

/**
 * The largest file, in bytes, the server takes: its healthcheck's `maxFileBytes`, held for the session. Undefined where
 * the server reports none or the healthcheck failed, which skips the size pre-check and leaves it to the server's 413.
 */
export const maxFileBytesQuery = queryOptions({
  queryKey: ["max-file-bytes"],
  queryFn: async () => (await apiClient.healthcheck({})).maxFileBytes || null,
  staleTime: Infinity,
  retry: false,
});
