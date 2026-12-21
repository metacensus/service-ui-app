import TopicTabHeading from "@/components/partials/TopicTabHeading";
import { ErrorState, LoadingState } from "@metacensus/library-ui";
import CountRow from "./components/CountRow";
import SinceBand from "./components/SinceBand";
import { useTopicRecords } from "./data/frame";
import { bandItems, tiles } from "./model/counts";
import Activity from "./panels/Activity";
import OpenForYou from "./panels/OpenForYou";
import Pipeline from "./panels/Pipeline";
import RunAndMembers from "./panels/RunAndMembers";
import StatementsAndQuestions from "./panels/StatementsAndQuestions";
import Topic from "./panels/Topic";

/** What is new since the reader last acted and a count for each of the topic's pages, above the panels that survey the topic. */
const Frame = ({ topicId }: { topicId: string }) => {
  const { records, since, userId, isPending, isError, refetch } = useTopicRecords(topicId);
  if (isError) return <ErrorState onRetry={() => void refetch()}>Could not load what is new in this topic.</ErrorState>;
  if (isPending || !records || !since) return <LoadingState label="Loading what is new in this topic" />;
  return (
    <>
      <SinceBand label={since.label} items={bandItems(topicId, records, since, userId)} />
      <CountRow tiles={tiles(topicId, records, since)} />
    </>
  );
};

/** A topic's dashboard: the band and counts, then the slots for each part of the work. */
const TopicDashboard = ({ topicId }: { topicId: string }) => (
  <div className="mt-6 flex w-full min-w-0 flex-col gap-4">
    <TopicTabHeading>Dashboard</TopicTabHeading>
    <Frame topicId={topicId} />
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="min-w-0 lg:col-span-2">
        <OpenForYou topicId={topicId} />
      </div>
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
  </div>
);

export default TopicDashboard;
