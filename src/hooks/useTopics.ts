import { useQuery } from "@tanstack/react-query";
import type { TopicRecord, TopicSigned } from "@metacensus/library-api";
import { topicsQuery, topicQuery } from "./queries";

/** A topic as the pages read it: its fields beside its id, with none once it is removed. */
export const flatTopic = (topic: TopicSigned): TopicRecord => ({
  name: "",
  description: "",
  ...topic.content,
  id: topic.id,
  recorded: topic.recorded,
  authorId: topic.authorId,
  ...(topic.removal && { removal: topic.removal }),
});

const flatTopics = (topics: TopicSigned[]) => topics.map(flatTopic);

export const useTopics = () => useQuery({ ...topicsQuery, select: flatTopics });

export const useTopic = (topicId: string) => useQuery({ ...topicQuery(topicId), select: flatTopic });

export const useTopicSigned = (topicId: string) => useQuery(topicQuery(topicId));
