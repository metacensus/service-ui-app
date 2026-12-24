import "@/features/pdf-reader";
import { Button, Card, DescriptionList, EmptyState, ErrorState, LoadingState, Notice, SourceRef } from "@metacensus/library-ui";
import { ReadingLayout } from "@metacensus/library-ui/pdf";
import type { Question } from "@metacensus/library-api";
import { useState } from "react";
import { PaperLink } from "@/features/papers";
import { cellSubject, cellText, runEvidence, usePaperPdf } from "@/features/extraction";
import { useSelf } from "@/hooks/useGetUserId";
import { formatDateTime } from "@/lib/date";
import { useEvidenceQuestions } from "../hooks/useEvidenceQuestions";
import { useFindings, type FoundPaper } from "../hooks/useFindings";
import { withheldPapers, withheldReason } from "../model/evidenceQuestion";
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

function PaperFindings({ topicId, paper, withheld }: { topicId: string; paper: FoundPaper; withheld?: Question[] }) {
  const [open, setOpen] = useState(false);
  const rows = paper.result?.rows.length ?? 0;
  const heading = `found-${paper.paperId}`;
  const body = `${heading}-rows`;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-3">
      <h4 id={heading} className="font-semibold">
        <PaperLink topicId={topicId} paperId={paper.paperId} />
      </h4>
      {withheld ? (
        <p className="text-sm text-muted-foreground">{withheldReason(withheld)}</p>
      ) : paper.unread ? (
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
  const found = useFindings(topicId);
  const questions = useEvidenceQuestions(topicId);
  const self = useSelf();
  const { data, error, isPending, refetch } = found;
  // A member's findings wait on what they hold: nothing shows before both reads settle.
  const gateError = questions.error ?? self.error;
  if (isPending || (!gateError && (questions.isPending || self.isPending)))
    return <LoadingState label="Loading the run's results" lines={2} />;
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
  if (gateError || !questions.data)
    return (
      <ErrorState
        onRetry={() => {
          if (questions.error) void questions.refetch();
          if (self.error) void self.refetch();
        }}
      >
        The run&rsquo;s results could not be loaded.
      </ErrorState>
    );
  if (!data) return <EmptyState>Results across the papers appear here once a run over them finishes.</EmptyState>;
  const withheld = withheldPapers(questions.data, self.data?.id);
  const shown = data.papers.filter((p) => !withheld.has(p.paperId));
  const hidden = data.papers.length - shown.length;
  const open = [...new Set(data.papers.flatMap((p) => withheld.get(p.paperId) ?? []))];
  return (
    <div className="mt-2 flex flex-col gap-6">
      <p>
        From run {data.run.name}, recorded {formatDateTime(data.run.recorded ?? "")}.
      </p>
      {hidden > 0 && (
        <Notice tone="info">
          {hidden === 1 ? "1 paper is" : `${hidden} papers are`} hidden. {withheldReason(open)}
        </Notice>
      )}
      <Effects run={data.run} papers={shown} agreed={data.agreed} />
      <section aria-labelledby="found-papers" className="flex flex-col gap-4">
        <h3 id="found-papers" className="font-bold">
          Paper by paper
        </h3>
        {data.papers.map((paper) => (
          <PaperFindings key={paper.paperId} topicId={topicId} paper={paper} withheld={withheld.get(paper.paperId)} />
        ))}
      </section>
    </div>
  );
}
