import { ErrorState, LoadingState, Notice } from "@metacensus/library-ui";
import { NoRun, runLabel, useRunTerms } from "@/features/extraction";
import { useFindings } from "../hooks/useFindings";
import { useWithheld } from "../hooks/useWithheld";
import { isRefusal, refusal } from "../model/refusal";
import Effects from "./Effects";
import PaperByPaper from "./PaperByPaper";

export default function Findings({ topicId }: { topicId: string }) {
  const found = useFindings(topicId);
  const gate = useWithheld(topicId);
  const { terms, isPending: termsPending, isFetching: termsFetching } = useRunTerms(topicId, found.data?.run);
  const pending = found.isPending || gate.isPending || termsPending;
  return (
    <LoadingState
      label="Loading the run's results"
      count={2}
      loading={pending || found.isFetching || gate.isFetching || termsFetching}
    >
      {!pending && <Found topicId={topicId} found={found} gate={gate} terms={terms} />}
    </LoadingState>
  );
}

function Found({
  topicId,
  found: { data, why, error, refetch },
  gate,
  terms,
}: {
  topicId: string;
  found: ReturnType<typeof useFindings>;
  gate: ReturnType<typeof useWithheld>;
  terms: ReturnType<typeof useRunTerms>["terms"];
}) {
  if (isRefusal(error))
    return (
      <Notice tone="info">
        {refusal(error, {
          unavailable: "Run results are not available yet.",
          fallback: "The run's results could not be loaded.",
          notMember: "Only this topic's members can see its run results.",
        })}
      </Notice>
    );
  if (error) return <ErrorState onRetry={refetch}>The run&rsquo;s results could not be loaded.</ErrorState>;
  if (gate.error || !gate.withheld)
    return <ErrorState onRetry={gate.retry}>The run&rsquo;s results could not be loaded.</ErrorState>;
  if (!data) return <NoRun why={why} />;
  const withheld = gate.withheld;
  const shown = data.papers.filter((p) => !withheld.has(p.paperId));
  const hidden = data.papers.length - shown.length;
  return (
    <div className="mt-2 flex flex-col gap-6">
      <p>
        From run {runLabel(data.run)}.
      </p>
      {hidden > 0 && (
        <Notice tone="info">
          {hidden === 1 ? "1 paper is" : `${hidden} papers are`} hidden from the effects.
        </Notice>
      )}
      <Effects run={data.run} papers={shown} agreed={data.agreed} terms={terms} />
      <section aria-labelledby="found-papers" className="flex flex-col gap-4">
        <h3 id="found-papers" className="font-bold">
          Paper by paper
        </h3>
        <PaperByPaper topicId={topicId} run={data.run} papers={data.papers} withheld={withheld} terms={terms} />
      </section>
    </div>
  );
}
