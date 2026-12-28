import TopicTabHeading from "@/components/partials/TopicTabHeading";
import { useExtractionTab } from "@/features/extraction";
import { ErrorState } from "@metacensus/library-ui";
import SinceBand from "./components/SinceBand";
import { useTopicRecords } from "./data/frame";
import { DATED_READS, SINCE_READS, bandItems, type RecordKind } from "./model/counts";
import Activity from "./panels/Activity";
import OpenForYou from "./panels/OpenForYou";
import Pipeline from "./panels/Pipeline";
import RunAndMembers from "./panels/RunAndMembers";
import StatementsAndQuestions from "./panels/StatementsAndQuestions";
import Topic from "./panels/Topic";

/**
 * A topic's dashboard: what waits on the reader, what is new, then the slots for each part of the work. When every one of the topic's
 * records fails to load, the API is down rather than one read, so the page says so once, with one retry, in place of a
 * failure in every panel.
 */
const TopicDashboard = ({ topicId }: { topicId: string }) => {
  const topic = useTopicRecords(topicId);
  const extraction = useExtractionTab(topicId);
  const kinds = Object.keys(topic.reads) as RecordKind[];
  const { records, since, userId, reads, retry } = topic;
  const unread = (since ? DATED_READS : SINCE_READS).filter((kind) => !records[kind]).map((kind) => ({ kind, failed: reads[kind].isError }));
  const down = kinds.every((kind) => topic.reads[kind].isError);
  return (
    <div className="mt-6 flex w-full min-w-0 flex-col gap-4">
      <TopicTabHeading>Dashboard</TopicTabHeading>
      {down ? (
        <ErrorState onRetry={topic.retry(kinds)}>
          Could not load this topic: every one of its reads failed.
        </ErrorState>
      ) : (
        <>
          <OpenForYou topicId={topicId} />
          <SinceBand
            label={since?.label}
            items={since ? bandItems(topicId, records, since, userId, extraction) : []}
            unread={unread}
            retry={(kind) => retry([kind])}
          />
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="min-w-0 lg:col-span-2">
              <Topic topicId={topicId} />
            </div>
            <div className="min-w-0">
              <Pipeline topicId={topicId} />
            </div>
            <div className="min-w-0">
              <StatementsAndQuestions topicId={topicId} />
            </div>
            <Activity topicId={topicId} />
            <div className="min-w-0 lg:col-span-2">
              <RunAndMembers topicId={topicId} />
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default TopicDashboard;
