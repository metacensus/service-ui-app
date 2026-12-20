import "@/features/pdf-reader";
import { Button, Card, DescriptionList, EmptyState, ErrorState, LoadingState, Notice, SourceRef } from "@metacensus/library-ui";
import { ReadingLayout } from "@metacensus/library-ui/pdf";
import { useState } from "react";
import { PaperLink } from "@/features/papers";
import { cellSubject, cellText, runEvidence, usePaperPdf } from "@/features/extraction";
import { formatDateTime } from "@/lib/date";
import { useFindings, type FoundPaper } from "../hooks/useFindings";
import { UNREAD } from "../model/findings";
import { isRefusal, refusal } from "../model/refusal";
import Effects from "./Effects";

function PaperRows({ paper }: { paper: FoundPaper }) {
  const evidence = runEvidence({ ...paper, pdf: usePaperPdf(paper) });
  return (
    <ReadingLayout evidence={evidence}>
      {(paper.result?.rows ?? []).map((row) => (
        <div key={row.key} className={row.parentKey ? "ml-6" : undefined}>
          <Card level={5} title={row.entity}>
            <DescriptionList
              items={row.cells.map((cell) => ({
                label: cell.field,
                value: (
                  <SourceRef evidence={evidence} subject={cellSubject(row.key, cell.field)}>
                    {cellText(cell)}
                  </SourceRef>
                ),
              }))}
            />
          </Card>
        </div>
      ))}
    </ReadingLayout>
  );
}

function PaperFindings({ topicId, paper }: { topicId: string; paper: FoundPaper }) {
  const [open, setOpen] = useState(false);
  const rows = paper.result?.rows.length ?? 0;
  const heading = `found-${paper.paperId}`;
  const body = `${heading}-rows`;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-3">
      <h4 id={heading} className="font-semibold">
        <PaperLink topicId={topicId} paperId={paper.paperId} />
      </h4>
      {paper.unread ? (
        <p className="text-sm text-muted-foreground">{UNREAD[paper.unread]}</p>
      ) : rows === 0 ? (
        <p className="text-sm text-muted-foreground">The run holds no rows for this paper.</p>
      ) : (
        <>
          <div>
            <Button variant="secondary" aria-expanded={open} aria-controls={body} onClick={() => setOpen(!open)}>
              {open ? "Hide its findings" : "Show its findings"}
            </Button>
          </div>
          <div id={body} className="flex flex-col gap-3">
            {/* Mounted once opened, so no file list is read before. */}
            {open && <PaperRows paper={paper} />}
          </div>
        </>
      )}
    </section>
  );
}

export default function Findings({ topicId }: { topicId: string }) {
  const { data, error, isPending, refetch } = useFindings(topicId);
  if (isPending) return <LoadingState label="Loading the run's results" lines={2} />;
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
  if (!data) return <EmptyState>Results across the papers appear here once a run over them finishes.</EmptyState>;
  return (
    <div className="mt-2 flex flex-col gap-6">
      <p>
        From run {data.run.name}, recorded {formatDateTime(data.run.recorded ?? "")}.
      </p>
      <Effects run={data.run} papers={data.papers} agreed={data.agreed} />
      <section aria-labelledby="found-papers" className="flex flex-col gap-4">
        <h3 id="found-papers" className="font-bold">
          Paper by paper
        </h3>
        {data.papers.map((paper) => (
          <PaperFindings key={paper.paperId} topicId={topicId} paper={paper} />
        ))}
      </section>
    </div>
  );
}
