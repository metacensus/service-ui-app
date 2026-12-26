"use client";

import { useRef, useState } from "react";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import { LoadingState } from "@metacensus/library-ui";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { PapersFilter, useShownPapers } from "@/features/reviewer-workspace/components/schema/PapersFilter";
import { SchemaLegend } from "@/features/reviewer-workspace/components/schema/SchemaLegend";
import { SchemaTree } from "@/features/reviewer-workspace/components/schema/SchemaTree";
import { RunName } from "@/features/extraction";
import { useApiSchemaSummary } from "@/features/reviewer-workspace/data/api-schema";
import { useRunSnapshot } from "@/features/reviewer-workspace/hooks/useRunSnapshot";
import { strayLine } from "@/features/reviewer-workspace/model/schemaFrames";

const NO_PAPERS: string[] = [];

interface Props {
  params: { topicId: string };
}

const TopicReviewSchema = ({ params }: Props) => {
  const { topicId } = params;
  const { runId } = useRunSnapshot(topicId);
  const schema = useApiSchemaSummary(topicId, runId);

  const [picked, setPicked] = useState<string | null>(null);
  const frame = schema.frames?.find((entry) => entry.sha256 === picked) ?? schema.frames?.at(-1);

  // Every paper of the frame is shown until the filter leaves some out.
  const framePapers = frame?.paperIds ?? NO_PAPERS;
  const [paperIds, setPaperIds] = useShownPapers(frame?.sha256, framePapers);
  const header = useRef<HTMLDivElement>(null);
  const stray = strayLine(schema.stray);

  const counting =
    schema.total !== undefined && schema.read + schema.failed < schema.total;

  return (
    // The legend is fixed over the page's foot, so the last row of the tree scrolls clear of it. `--schema-drawer` is
    // the table drawer's height, read by the drawer, the room and canvas of the tree, and the legend's lift.
    <div className="pb-28 [--schema-drawer:45vh]">
      <ReviewSubNav topicId={topicId} />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 py-2" ref={header}>
        <RunName topicId={topicId} />
        {frame && <PapersFilter topicId={topicId} paperIds={framePapers} shown={paperIds} onChange={setPaperIds} />}
      </div>
      {!runId && <NoExtraction topicId={topicId} />}

      {schema.isLoading && <LoadingState label="Loading the schema" className="mt-6" />}

      {schema.isError && (
        <div className="mt-6 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          No extraction schema is available for this topic yet.
        </div>
      )}

      {frame && (counting || schema.failed > 0) && (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          {counting ? "Counting values: " : "Values counted over "}
          {schema.read} of {schema.total} papers read
          {schema.failed > 0 && `; ${schema.failed} could not be read`}.
        </p>
      )}

      {stray && (
        <p className="mt-6 text-sm font-medium text-foreground" role="status">
          {stray}
        </p>
      )}

      {frame && schema.frames && <SchemaLegend frames={schema.frames} frame={frame} onSelect={setPicked} />}

      {frame && framePapers.length > 0 && paperIds.size === 0 && (
        <p className="mt-4 text-sm font-medium text-foreground" role="status">
          No paper is shown, so every count reads 0. Tick a paper above to count over it.
        </p>
      )}

      {runId && frame && <SchemaTree frame={frame} key={`${runId}:${frame.sha256}`} header={header} paperIds={paperIds} runId={runId} topicId={topicId} />}
    </div>
  );
};

export default TopicReviewSchema;
