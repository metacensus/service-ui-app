import { propsQuery } from "@/hooks/useProps";
import { topicsQuery } from "@/hooks/useTopics";
import { apiClient } from "@/lib/apiClient";
import { nextWrite } from "@/lib/signingActivity";
import { Prop_Type, type TopicRecord } from "@metacensus/library-api";
import { mutationOptions, type QueryClient } from "@tanstack/react-query";

export type NewTopic = Pick<TopicRecord, "name" | "description"> & {
  question: string;
  /** The topic an earlier attempt created, so a retry proposes only its question. */
  topicId?: string;
};

/** The prompts a press asks: the topic's and its question's, or only the question's once a retry holds the topic. */
export const topicAsks = (created?: string) => (created === undefined ? ["the topic", "its question"] : undefined);

/** Two signed writes: the topic, then its question as a `TopicQuestion` prop. */
export const createTopicMutation = (
  queryClient: QueryClient,
  onTopicCreated: (topicId: string) => void,
  onCreated: (topicId: string) => void
) =>
  mutationOptions({
    mutationFn: async ({ question, topicId: created, ...content }: NewTopic) => {
      let topicId = created;
      if (topicId === undefined) {
        topicId = (await apiClient.createTopic({ content })).id;
        onTopicCreated(topicId);
        // The question's own prompt is next, so the line goes back to waiting for it.
        nextWrite();
        await queryClient.invalidateQueries({ queryKey: topicsQuery.queryKey });
      }
      await apiClient.createProp({
        topicId,
        content: { topicId, type: Prop_Type.TopicQuestion, description: question },
      });
      await queryClient.invalidateQueries({ queryKey: propsQuery(topicId).queryKey });
      return topicId;
    },
    onSuccess: onCreated,
  });
