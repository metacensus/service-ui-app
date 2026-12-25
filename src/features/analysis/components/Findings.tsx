import { EmptyState, ErrorState, LoadingState, Notice } from "@metacensus/library-ui";
import { runLabel } from "@/features/extraction";
import { useFindings } from "../hooks/useFindings";
import { useWithheld } from "../hooks/useWithheld";
import { isRefusal, refusal } from "../model/refusal";
import Effects from "./Effects";
import PaperByPaper from "./PaperByPaper";

export default function Findings({ topicId }: { topicId: string }) {
  const { data, error, isPending, refetch } = useFindings(topicId);
  const gate = useWithheld(topicId);
  if (isPending || gate.isPending) return <LoadingState label="Loading the run's results" lines={2} />;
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
  if (!data) return <EmptyState>Results across the papers appear here once a run over them finishes.</EmptyState>;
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
      <Effects topicId={topicId} run={data.run} papers={shown} agreed={data.agreed} />
      <section aria-labelledby="found-papers" className="flex flex-col gap-4">
        <h3 id="found-papers" className="font-bold">
          Paper by paper
        </h3>
        <PaperByPaper topicId={topicId} run={data.run} papers={data.papers} withheld={withheld} />
      </section>
    </div>
  );
}
