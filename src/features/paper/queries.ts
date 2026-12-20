import { apiClient } from "@/lib/apiClient";
import { queryOptions } from "@tanstack/react-query";

/** The paper with the publication its route answers it with. */
export const paperQuery = (topicId: string, paperId: string) =>
  queryOptions({
    queryKey: ["paper", topicId, paperId],
    queryFn: () => apiClient.unsigned.getPaper({ topicId, paperId }),
  });
