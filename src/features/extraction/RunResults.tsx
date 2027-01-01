import {
  Card,
  Chip,
  DescriptionList,
  EmptyState,
  ErrorState,
  LoadingState,
  SourceRef,
  runEntityName,
  runFieldNames,
  type Evidence,
  type RunTerms,
} from "@metacensus/library-ui";
import { useWithheld } from "@/features/analysis/hooks/useWithheld";
import { withheldReason } from "@/features/analysis/model/evidenceQuestion";
import { isRefusal, refusal } from "@/features/analysis/model/refusal";
import type { Question, ResultRow, ReviewItem } from "@metacensus/library-api";
import type { PdfSource } from "@metacensus/library-ui/pdf";
import { useQuery } from "@tanstack/react-query";
import { papersQuery, useTopicPapers } from "@/features/papers";
import {
  cellSubject,
  itemSubject,
  reviewItemText,
  runEvidence,
  runResultsUnavailable,
  cellText,
  type RunResultsData,
} from "./runModel";
import { NoRun } from "./NoRun";
import { usePaperPdf, useRunResults, useRunSelection, useRunTerms } from "./runQueries";

type RunResultsProps = {
  topicId: string;
  paperId: string;
  paperTitle: string;
};

type RunResultsViewProps = Pick<RunResultsProps, "paperId" | "paperTitle"> & { paperName: string };

function Row({ row, evidence, terms }: { row: ResultRow; evidence: Evidence; terms: RunTerms }) {
  return (
    <div className={row.parentKey ? "ml-6" : undefined}>
      <Card
        level={3}
        title={runEntityName(row.entity)}
        meta={row.parentKey ? `${row.key}, within ${row.parentKey}` : row.key}
      >
        <DescriptionList
          items={row.cells.map((cell) => ({
            label: runFieldNames(row.entity, [cell.field])[0],
            value: (
              <SourceRef evidence={evidence} subject={cellSubject(row.key, cell.field)}>
                {cellText(cell, terms)}
              </SourceRef>
            ),
          }))}
        />
      </Card>
    </div>
  );
}

type ReviewOf = { evidence: Evidence; rows: readonly ResultRow[]; terms: RunTerms };

function ReviewItemCard({ item, evidence, rows, terms }: { item: ReviewItem } & ReviewOf) {
  const text = reviewItemText(item, rows);
  return (
    <Card
      level={3}
      title={terms.reviewKind(item.kind)}
      status={item.mandatory ? <Chip family="red">Mandatory</Chip> : undefined}
      tags={item.tier ? <Chip family="grey">{terms.tier(item.tier)}</Chip> : undefined}
      meta={item.seconds > 0 ? `About ${item.seconds} s` : undefined}
    >
      {text && (
        <SourceRef evidence={evidence} subject={itemSubject(item.key)}>
          {text}
        </SourceRef>
      )}
    </Card>
  );
}

function ReviewList({ id, title, items, children, ...of }: { id: string; title: string; items: ReviewItem[]; children: string } & ReviewOf) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {items.length === 0 ? (
        <EmptyState title="Nothing to review">{children}</EmptyState>
      ) : (
        items.map((item) => <ReviewItemCard key={item.key} item={item} {...of} />)
      )}
    </section>
  );
}

export function RunResultsView({
  data,
  paperId,
  paperTitle,
  paperName,
  pdf,
  withheld,
  terms,
}: { data: RunResultsData; pdf?: PdfSource; withheld?: readonly Question[]; terms: RunTerms } & RunResultsViewProps) {
  if (withheld)
    return (
      <section aria-labelledby="run-rows" className="flex flex-col gap-3">
        <h2 id="run-rows" className="text-lg font-semibold">
          Extracted rows
        </h2>
        <p>Run {data.run.name}.</p>
        <p>{withheldReason(withheld)}</p>
      </section>
    );
  const evidence = runEvidence({ paperId, title: paperTitle, name: paperName, result: data.result, items: [...data.paperItems, ...data.runWideItems], pdf, terms });
  const rows = data.result?.rows ?? [];
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="run-rows" className="flex flex-col gap-3">
        <h2 id="run-rows" className="text-lg font-semibold">
          Extracted rows
        </h2>
        <p>Run {data.run.name}. Select a value to read the quoted evidence behind it.</p>
        {rows.length === 0 ? (
          <EmptyState title="No rows for this paper">The run holds no extracted rows for this paper.</EmptyState>
        ) : (
          rows.map((row) => <Row key={row.key} row={row} evidence={evidence} terms={terms} />)
        )}
      </section>
      <ReviewList id="run-review-set" title="Review set" items={data.paperItems} evidence={evidence} rows={rows} terms={terms}>
        The run's review set holds nothing for this paper.
      </ReviewList>
      <ReviewList id="run-wide-review-set" title="Run-wide review set" items={data.runWideItems} evidence={evidence} rows={rows} terms={terms}>
        The run's rules and vocabularies need no review.
      </ReviewList>
    </div>
  );
}

export function RunResults({ topicId, paperId, paperTitle }: RunResultsProps) {
  const { data, error, isPending, isFetching, refetch } = useRunResults(topicId, paperId);
  const why = useRunSelection(topicId).data?.why;
  // The files are read once the run's results are, and not for a topic without a run.
  const papers = useQuery({ ...papersQuery(topicId), enabled: !!data });
  const { name } = useTopicPapers(topicId);
  const gate = useWithheld(topicId);
  const { terms, isPending: termsPending, isFetching: termsFetching } = useRunTerms(topicId, data?.run);
  const pdf = usePaperPdf({
    publicationId: data ? papers.data?.find((p) => p.id === paperId)?.publicationId : undefined,
    publicationFileId: data?.run.papers.find((p) => p.paperId === paperId)?.publicationFileId ?? "",
  });
  const pending = isPending || gate.isPending || termsPending;
  const view = () => {
    if (runResultsUnavailable(error))
      return <EmptyState title="Run results are not available yet.">Try again later.</EmptyState>;
    if (isRefusal(error))
      return (
        <ErrorState>
          {refusal(error, {
            unavailable: "Run results are not available yet.",
            fallback: "The run's results could not be loaded.",
            notMember: "Only this topic's members can see its run results.",
          })}
        </ErrorState>
      );
    if (error) return <ErrorState onRetry={() => void refetch()}>The run's results could not be loaded.</ErrorState>;
    if (!data) return <NoRun why={why} />;
    if (gate.error || !gate.withheld)
      return <ErrorState onRetry={gate.retry}>The run's results could not be loaded.</ErrorState>;
    const withheld = gate.withheld.get(paperId);
    return (
      <RunResultsView data={data} paperId={paperId} paperTitle={paperTitle} paperName={name(paperId)} pdf={pdf} withheld={withheld} terms={terms} />
    );
  };
  return (
    <LoadingState
      label="Loading the run's results"
      loading={pending || isFetching || gate.isFetching || termsFetching}
    >
      {!pending && view()}
    </LoadingState>
  );
}
