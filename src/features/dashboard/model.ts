import {
  LINE_NEEDS,
  openLines,
  type LineKey,
  type OpenLine,
  type OpenRecords,
} from "@/features/topic-dashboard/model/open";

export type TopicRef = { id: string; name: string };

export type TopicRow = TopicRef & {
  /** When the member joined the topic. */
  joined: string | undefined;
};

/** What waits on the member in one topic, and what of it could not be drawn. */
export type TopicOpen = {
  topic: TopicRef;
  lines: OpenLine[];
  /** The lines whose reads failed, each with the reads it lacks. */
  lost: { key: LineKey; reads: (keyof OpenRecords)[] }[];
  /** Whether a line is still waiting on a read that has not failed. */
  arriving: boolean;
  /** Asks again for this topic's failed reads. */
  retry: () => void;
};

/** The reads home makes of a topic. Review is left out: its reads are a review set of megabytes per run, and each topic's dashboard counts it. */
export type HomeRead = Exclude<keyof OpenRecords, "review">;
export type HomeRecords = Partial<Omit<OpenRecords, "review">>;

const HOME_LINES = (Object.keys(LINE_NEEDS) as LineKey[]).filter((key) => key !== "review");

/** The member's open lines in a topic from the reads that have arrived; `failed` names the reads that did not. `review` is passed as `undefined`, so `openLines` leaves its line out. */
export function openOf(
  topic: TopicRef,
  records: HomeRecords,
  failed: ReadonlySet<HomeRead>,
): Omit<TopicOpen, "retry"> {
  const lacking = HOME_LINES.map((key) => ({
    key,
    reads: LINE_NEEDS[key].filter((read) => records[read as HomeRead] === undefined) as HomeRead[],
  })).filter(({ reads }) => reads.length > 0);
  const lost = lacking.filter(({ reads }) => reads.some((read) => failed.has(read)));
  return {
    topic,
    lines: openLines(topic.id, { ...records, review: undefined }),
    lost,
    arriving: lacking.length > lost.length,
  };
}

/** The stored ids are oldest first. */
export const recentTopics = (ids: string[] | undefined, topics: TopicRef[]): TopicRef[] =>
  [...(ids ?? [])]
    .reverse()
    .map((id) => topics.find((topic) => topic.id === id))
    .filter((topic): topic is TopicRef => topic !== undefined);
