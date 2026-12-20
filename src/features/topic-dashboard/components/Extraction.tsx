import { heatCellTone, type ExtractionSummary, type HeatCellTone, type Progress } from "../model";
import { useTopicPapers } from "@/features/papers";
import { useRouterLink } from "@/lib/routerLink";
import { cn } from "@/lib/utils";
import { Button, Card, DescriptionList, EmptyState, ErrorState, LoadingState } from "@metacensus/library-ui";
import type { Extraction as ExtractionRead } from "../data/reads";

// Local until library-ui has a heatmap.
const TONE_CLASSES: Record<HeatCellTone, string> = {
  none: "bg-white",
  open: "bg-gray-200",
  started: "bg-emerald-200",
  most: "bg-emerald-400",
  done: "bg-emerald-600",
};

const TONE_LEGEND: [HeatCellTone, string][] = [
  ["open", "Not started"],
  ["started", "Under way"],
  ["most", "Mostly done"],
  ["done", "All judged"],
];

const fmt = (n: number) => n.toLocaleString("en-US");
const cellTitle = (label: string, kind: string, p: Progress) =>
  p.total === 0
    ? `${label} · ${kind}: nothing to review`
    : `${label} · ${kind}: ${p.judged} of ${p.total} selected items judged`;

const none: Progress = { judged: 0, total: 0 };

export const ExtractionHeatmap = ({ summary, name }: { summary: ExtractionSummary; name: (paperId: string) => string }) => (
  <div className="flex flex-col gap-2">
    <div
      role="img"
      aria-label={`Review progress: ${summary.papersJudged} of ${summary.extracted} papers fully judged`}
      className="grid gap-y-1"
      style={{ gridTemplateColumns: "7rem 1fr" }}
    >
      {summary.kinds.map((kind) => (
        <div key={kind} className="contents">
          <span className="self-center text-[11px] font-semibold text-muted-foreground">
            {kind} {summary.byKind[kind]?.judged}/{summary.byKind[kind]?.total}
          </span>
          <div
            className="grid gap-px rounded-sm bg-gray-100 p-px"
            style={{
              gridTemplateColumns: `repeat(${Math.max(summary.papers.length, 1)}, minmax(0, 1fr))`,
            }}
          >
            {summary.papers.map((paper) => (
              <div
                key={paper.paperId}
                title={cellTitle(name(paper.paperId), kind, paper.byKind[kind] ?? none)}
                className={cn("h-4", TONE_CLASSES[heatCellTone(paper.byKind[kind] ?? none)])}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      <span>Each column is one paper.</span>
      {TONE_LEGEND.map(([tone, label]) => (
        <span key={tone} className="inline-flex items-center gap-1">
          <span className={cn("h-2.5 w-2.5 rounded-sm", TONE_CLASSES[tone])} />
          {label}
        </span>
      ))}
    </div>
  </div>
);

const body = ({ hasRun, summary, isPending, isError, refetch }: ExtractionRead, name: (paperId: string) => string) => {
  if (isPending) return <LoadingState label="Loading the extraction" />;
  if (isError || (hasRun && !summary))
    return <ErrorState onRetry={() => void refetch()}>Could not load the extraction for this topic.</ErrorState>;
  if (!summary) return <EmptyState>No extraction yet. Once the papers are extracted, their progress appears here.</EmptyState>;
  return (
    <div className="flex flex-col gap-5">
      <DescriptionList
        items={[
          { label: "Papers extracted", value: fmt(summary.extracted) },
          { label: "Papers failed", value: fmt(summary.failed) },
          { label: "Data rows", value: fmt(summary.rows) },
        ]}
      />
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">Review progress</h3>
          <span className="text-xs tabular-nums text-muted-foreground">
            {summary.papersJudged} of {summary.extracted} papers · {fmt(summary.overall.judged)} of{" "}
            {fmt(summary.overall.total)} selected items judged
          </span>
        </div>
        <ExtractionHeatmap summary={summary} name={name} />
      </div>
    </div>
  );
};

/** The topic's extraction run: its size, and how far review has come. */
const Extraction = ({ topicId, extraction }: { topicId: string; extraction: ExtractionRead }) => {
  const routerLink = useRouterLink();
  const { name } = useTopicPapers(topicId);
  const base = `/topics/${topicId}/topic-review`;
  const review = routerLink(base);
  const explore = routerLink(`${base}/data`);

  return (
    <Card
      title="Paper extraction"
      level={2}
      actions={
        extraction.hasRun && (
          <>
            <Button variant="secondary" href={review.href} {...review.linkProps}>
              Review
            </Button>
            <Button variant="text" href={explore.href} {...explore.linkProps}>
              Explore
            </Button>
          </>
        )
      }
    >
      {body(extraction, name)}
    </Card>
  );
};

export default Extraction;
