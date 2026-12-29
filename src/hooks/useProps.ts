import { useQuery } from "@tanstack/react-query";
import { propsQuery, topicVotesQuery, propVotesQuery } from "./queries";

export const useProps = (topicId: string) => useQuery(propsQuery(topicId));

export const useTopicVotes = (topicId: string) => useQuery(topicVotesQuery(topicId));

export const useVotes = (topicId: string, propId: string | undefined) => useQuery(propVotesQuery(topicId, propId));
