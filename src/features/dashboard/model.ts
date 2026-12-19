import { Prop_Type } from "@metacensus/library-api";

export type TopicRef = { id: string; name: string };

export type TopicRow = TopicRef & {
  /** Statements waiting on the member's vote. */
  awaiting: number | undefined;
  /** When the member joined the topic. */
  joined: string | undefined;
};

/** The topic's live statements the member has no vote on. */
export const awaitingVote = (
  props: readonly { id: string; content?: { type: Prop_Type }; removal?: unknown }[],
  myVotes: readonly { content?: { propId: string }; removal?: unknown }[]
): number => {
  const voted = new Set(myVotes.filter((vote) => !vote.removal).map((vote) => vote.content?.propId));
  return props.filter(
    (prop) => prop.content?.type === Prop_Type.Statement && !prop.removal && !voted.has(prop.id)
  ).length;
};

/** The stored ids are oldest first. */
export const recentTopics = (ids: string[] | undefined, topics: TopicRef[]): TopicRef[] =>
  [...(ids ?? [])]
    .reverse()
    .map((id) => topics.find((topic) => topic.id === id))
    .filter((topic): topic is TopicRef => topic !== undefined);
