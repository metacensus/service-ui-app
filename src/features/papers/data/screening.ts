import { apiClient } from "@/lib/apiClient";
import { queryOptions } from "@tanstack/react-query";
import { SCREENINGS, type ScreeningType } from "../model/screening";

/** Prefix of every screening read of a topic, so one invalidation refreshes them all. */
export const screeningKey = (topicId: string) => ["screening", topicId] as const;

export const screeningQuery = (topicId: string) =>
  queryOptions({
    queryKey: [...screeningKey(topicId), "topic"],
    queryFn: async () =>
      (await Promise.all(SCREENINGS.map(({ type }) => apiClient.listPropsSigned({ topicId, type })))).flat(),
  });

/**
 * One paper's props. The server stores a prop's subject unchecked, so what the
 * filter answers is held to the paper again.
 */
export const paperScreeningQuery = (topicId: string, paperId: string) =>
  queryOptions({
    queryKey: [...screeningKey(topicId), "paper", paperId],
    queryFn: async () =>
      (await apiClient.listPropsSigned({ topicId, paperId })).filter((prop) => prop.content?.subject?.paperId === paperId),
  });

/** A member proposes that the paper passes a screening. */
export const proposeScreening = (topicId: string, paperId: string, type: ScreeningType, description: string) =>
  apiClient.createProp({
    topicId,
    content: { topicId, type, description, subject: { paperId } },
  });
