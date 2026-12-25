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

export type TopicOpen = {
  topic: TopicRef;
  lines: OpenLine[];
  /** The lines whose reads failed. */
  lost: LineKey[];
  /** Whether a line is still waiting on a read that has not failed. */
  arriving: boolean;
  /** Asks again for this topic's failed reads. */
  retry: () => void;
};

/** Review is not read here: its reads are a review set of megabytes per run, and each topic's dashboard counts it. */
export type HomeRead = Exclude<keyof OpenRecords, "review">;
export type HomeReads = {
  [K in HomeRead]: { data: OpenRecords[K] | undefined; isError: boolean; refetch: () => unknown };
};

export const HOME_LINES = (Object.keys(LINE_NEEDS) as LineKey[]).filter((key) => key !== "review");

/** The member's open lines in a topic from its reads. `review` is `undefined`, so `openLines` leaves its line out. */
export function openOf(topic: TopicRef, reads: HomeReads): TopicOpen {
  const entries = Object.entries(reads) as [HomeRead, HomeReads[HomeRead]][];
  const records = Object.fromEntries(entries.map(([name, read]) => [name, read.data]));
  const lacking = HOME_LINES.map((key) => ({
    key,
    needs: LINE_NEEDS[key].filter((name) => records[name] === undefined),
  })).filter(({ needs }) => needs.length > 0);
  const lost = lacking.filter(({ needs }) => needs.some((name) => reads[name as HomeRead].isError));
  const failed = entries.filter(([, read]) => read.isError).map(([, read]) => read);
  return {
    topic,
    lines: openLines(topic.id, { ...records, review: undefined }),
    lost: lost.map(({ key }) => key),
    arriving: lacking.length > lost.length,
    retry: () => {
      for (const read of failed) void read.refetch();
    },
  };
}

/** The stored ids are oldest first. */
export const recentTopics = (ids: string[] | undefined, topics: TopicRef[]): TopicRef[] =>
  [...(ids ?? [])]
    .reverse()
    .map((id) => topics.find((topic) => topic.id === id))
    .filter((topic): topic is TopicRef => topic !== undefined);
