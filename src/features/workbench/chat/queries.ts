import { queryOptions } from "@tanstack/react-query";
import { AnalysisSession_State } from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { POLL_MS } from "../run/queries";

export const sessionQuery = (topicId: string, analysisSpecId: string, due: boolean) =>
  queryOptions({
    queryKey: ["analysisSession", topicId, analysisSpecId],
    queryFn: () => apiClient.unsigned.getAnalysisSession({ topicId, analysisSpecId }),
    retry: false,
    // A read that failed, or a session that failed, is not read again until the page is.
    refetchInterval: (query) =>
      query.state.status === "error" || query.state.data?.state === AnalysisSession_State.Failed
        ? false
        : due || query.state.data?.state === AnalysisSession_State.Reading
          ? POLL_MS
          : false,
  });
