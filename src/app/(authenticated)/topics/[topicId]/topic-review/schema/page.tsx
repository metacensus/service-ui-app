"use client";

import { useMemo, useState } from "react";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import { LoadingState } from "@metacensus/library-ui";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { FramePicker } from "@/features/reviewer-workspace/components/schema/FramePicker";
import { SchemaTree } from "@/features/reviewer-workspace/components/schema/SchemaTree";
import { RunName } from "@/features/extraction";
import { useApiSchemaSummary } from "@/features/reviewer-workspace/data/api-schema";
import { useRunSnapshot } from "@/features/reviewer-workspace/hooks/useRunSnapshot";
import { strayLine } from "@/features/reviewer-workspace/model/schemaFrames";
import { recordTreeOf } from "@/features/reviewer-workspace/model/schemaRecords";

interface Props {
  params: { topicId: string };
}

const TopicReviewSchema = ({ params }: Props) => {
  const { topicId } = params;
  const { runId } = useRunSnapshot(topicId);
  const schema = useApiSchemaSummary(topicId, runId);

  const [picked, setPicked] = useState<string | null>(null);
  const frame = schema.frames?.find((entry) => entry.sha256 === picked) ?? schema.frames?.at(-1);

  // Every paper of the frame is shown.
  const tree = useMemo(
    () => frame && recordTreeOf(frame.groups, frame.results, new Set(frame.paperIds)),
    [frame]
  );
  const stray = strayLine(schema.stray);

  const isLoading = schema.isLoading;
  const hasError = schema.isError;
  const counting =
    schema.total !== undefined && schema.read + schema.failed < schema.total;

  return (
    <div>
      <ReviewSubNav topicId={topicId} />
      <RunName topicId={topicId} />
      {!runId && <NoExtraction topicId={topicId} />}

      {isLoading && <LoadingState label="Loading the schema" className="mt-6" />}

      {hasError && (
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

      {frame && schema.frames && (
        <FramePicker frames={schema.frames} frame={frame} topicId={topicId} onSelect={setPicked} />
      )}

      {runId && frame && tree && <SchemaTree key={`${runId}:${frame.sha256}`} tree={tree} />}
    </div>
  );
};

export default TopicReviewSchema;
