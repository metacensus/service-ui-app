import CreatePaper from "@/components/forms/CreatePaper/CreatePaper";
import { BulkImportPapers } from "@/components/forms/CreateProtocol/BulkImportPapers";
import { runsQuery, useRunParam } from "@/features/extraction";
import { useTopicMembers } from "@/features/members";
import { PaperLink, papersQuery, screeningQuery } from "@/features/papers";
import { useSelf } from "@/hooks/useGetUserId";
import { topicVotesQuery } from "@/hooks/useProps";
import { useTopic } from "@/hooks/useTopics";
import { useRouterLink } from "@/lib/routerLink";
import { Button, Card, Dialog, EmptyState, ErrorState, LoadingState } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { pagesOf } from "../model/pages";
import { PIPELINE_READS, pipeline, type Pipeline as PipelineData, type PipelineRead, type Row, type Segment } from "../model/pipeline";
import { sinceOf } from "../model/since";
import { retryFailed, type Read } from "../data/read";
import { useExtractionTab } from "@/features/extraction";
import { useMember } from "./useMember";

type Form = "bulkImport" | "submitPaper";

const TONES: Record<Segment["tone"], string> = {
  positive: "bg-[var(--mc-tone-positive-ink)]",
  problem: "bg-[var(--mc-tone-problem-ink)]",
  progress: "bg-[var(--mc-tone-progress-ink)]",
  neutral: "bg-[var(--mc-tone-neutral-ink)]",
};

/** The reads of the rows beyond the papers: which failed, and how to ask again for them. */
type Reads = { failed: (read: PipelineRead) => boolean; retry: (reads: readonly PipelineRead[]) => () => void };

/** What a row shows in place of its bar while its reads have not arrived: that they failed, with a retry, or that they are on their way. */
const Unread = ({ row, reads }: { row: Row; reads: Reads }) => {
  const lost = row.missing.filter(reads.failed);
  return lost.length > 0 ? (
    <ErrorState onRetry={reads.retry(lost)}>Could not load the {lost.map((read) => PIPELINE_READS[read]).join(" or ")}.</ErrorState>
  ) : (
    <LoadingState label={`Loading ${row.name}`} count={1} />
  );
};

/** One row: its name, then its papers as links side by side on the scale every row shares. */
const PipelineRow = ({ row, total, reads }: { row: Row; total: number; reads: Reads }) => {
  const routerLink = useRouterLink();
  return (
    <li className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium [overflow-wrap:anywhere]">{row.name}</span>
        {row.note && <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.note}</span>}
      </div>
      {row.missing.length > 0 ? (
        <Unread row={row} reads={reads} />
      ) : (
        <>
          <div className="flex h-3 overflow-hidden rounded-md border border-input bg-background">
            {row.segments.map((segment) => {
              const { href, linkProps } = routerLink(segment.to);
              return (
                <a
                  key={segment.key}
                  href={href}
                  {...linkProps}
                  title={segment.title}
                  aria-label={segment.title}
                  style={{ width: `${(segment.count / total) * 100}%` }}
                  className={`${TONES[segment.tone]} h-full min-w-6 border-r border-background last:border-r-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2`}
                />
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]" aria-hidden={row.segments.length > 0 ? true : undefined}>
            {row.segments.length > 0 ? row.segments.map((segment) => segment.text).join(" · ") : row.empty}
          </p>
        </>
      )}
    </li>
  );
};

/** The topic's newest papers, each by its short cite and marked when it arrived after the reader last acted. */
const Newest = ({ topicId, newest }: { topicId: string; newest: PipelineData["newest"] }) => (
  <div className="flex flex-col gap-1">
    <h3 className="text-sm font-semibold">Newest papers</h3>
    <ul className="flex flex-col gap-1 text-sm">
      {newest.map(({ paperId, isNew }) => (
        <li key={paperId} className="flex min-w-0 flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
          <PaperLink topicId={topicId} paperId={paperId} />
          {isNew && <span className="rounded-sm border border-border px-1 text-xs text-muted-foreground">New</span>}
        </li>
      ))}
    </ul>
  </div>
);

type CardProps = {
  topicId: string;
  /** The pipeline, or why there is none yet. */
  state: { kind: "loading" } | { kind: "failed"; retry: () => void } | { kind: "done"; pipeline: PipelineData; reads: Reads };
  member: boolean;
  onBulkImport: () => void;
  onSubmit: () => void;
};

/** Where the topic's papers stand, and how a member adds more. */
export const PipelineCard = ({ topicId, state, member, onBulkImport, onSubmit }: CardProps) => {
  const routerLink = useRouterLink();
  const adding = (
    <>
      <Button variant="secondary" onClick={onBulkImport}>
        Import from PubMed
      </Button>
      <Button variant="secondary" onClick={onSubmit}>
        Add paper
      </Button>
    </>
  );
  const proposing = routerLink(pagesOf(topicId).papers);
  return (
    <Card title="Papers" level={2} action={member && state.kind === "done" && state.pipeline.total > 0 ? adding : undefined}>
      {state.kind === "loading" ? (
        <LoadingState label="Loading the papers" />
      ) : state.kind === "failed" ? (
        <ErrorState onRetry={state.retry}>Could not load where the papers stand.</ErrorState>
      ) : state.pipeline.total === 0 ? (
        <EmptyState action={member ? adding : undefined} title={member ? "No papers have been added to this topic yet. Import them from PubMed or add one." : "The topic's members add its papers."} />
      ) : (
        <div className="flex flex-col gap-4">
          <ul aria-label="Where the papers stand" className="flex flex-col gap-3">
            {state.pipeline.rows.map((row) => (
              <PipelineRow key={row.key} row={row} total={state.pipeline.total} reads={state.reads} />
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Each split tallies the members at the time of each proposal. It is not a decision.
            {!state.pipeline.proposed && state.pipeline.rows.every((row) => row.missing.length === 0) && (
              <>
                {" "}
                No screening proposed yet:{" "}
                <a href={proposing.href} {...proposing.linkProps} className="underline underline-offset-2">
                  propose one on Papers
                </a>
                .
              </>
            )}
          </p>
          <Newest topicId={topicId} newest={state.pipeline.newest} />
        </div>
      )}
    </Card>
  );
};

/** Where the topic's papers stand, and how a member adds more. */
const Pipeline = ({ topicId }: { topicId: string }) => {
  const self = useSelf();
  const { member } = useMember(topicId);
  const members = useTopicMembers(topicId);
  const papers = useQuery(papersQuery(topicId));
  const screening = useQuery(screeningQuery(topicId));
  const votes = useQuery(topicVotesQuery(topicId));
  const runs = useQuery(runsQuery(topicId));
  const runId = useRunParam();
  const extraction = useExtractionTab(topicId);
  const topic = useTopic(topicId).data;
  const [form, setForm] = useState<Form | null>(null);
  const close = () => setForm(null);
  const forTopic = topic ? ` for ${topic.name}` : "";

  // The papers are the scale every row shares; each other read serves its own rows.
  const others: Record<PipelineRead, Read> = { props: screening, votes, runs, members };
  const state: CardProps["state"] = papers.isError
    ? { kind: "failed", retry: retryFailed([papers]) }
    : self.isPending || !papers.data
      ? { kind: "loading" }
      : {
          kind: "done",
          pipeline: pipeline(
            topicId,
            { papers: papers.data, props: screening.data, votes: votes.data, runs: runs.data, runId, members: members.data },
            votes.data && members.data ? sinceOf(self.data?.id, votes.data, members.data) : null,
            extraction
          ),
          reads: { failed: (read) => others[read].isError, retry: (reads) => retryFailed(reads.map((read) => others[read])) },
        };

  return (
    <>
      <PipelineCard
        topicId={topicId}
        state={state}
        member={member}
        onBulkImport={() => setForm("bulkImport")}
        onSubmit={() => setForm("submitPaper")}
      />
      <Dialog side="end" open={form !== null} onClose={close} title={form === "bulkImport" ? `Import from PubMed${forTopic}` : `Add a paper${forTopic}`}>
        {form === "bulkImport" && <BulkImportPapers topicId={topicId} onSuccess={close} />}
        {form === "submitPaper" && <CreatePaper topicId={topicId} setDrawerOpen={close} />}
      </Dialog>
    </>
  );
};

export default Pipeline;
