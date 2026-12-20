"use client";

import { useMemo } from "react";
import NoExtraction from "@/features/reviewer-workspace/components/NoExtraction";
import { LoadingState } from "@metacensus/library-ui";
import ReviewSubNav from "@/features/reviewer-workspace/components/ReviewSubNav";
import { SchemaDiagram } from "@/features/reviewer-workspace/components/schema/SchemaDiagram";
import { RunName } from "@/features/extraction";
import { useApiSchemaSummary } from "@/features/reviewer-workspace/data/api-schema";
import { useRunSnapshot } from "@/features/reviewer-workspace/hooks/useRunSnapshot";
import { buildSchemaExplorerModel } from "@/features/reviewer-workspace/model/schemaView";

interface Props {
  params: { topicId: string };
}

const TopicReviewSchema = ({ params }: Props) => {
  const { topicId } = params;
  const { runId, manifestQuery } = useRunSnapshot(topicId);
  const schema = useApiSchemaSummary(topicId, runId);

  const manifest = manifestQuery.data;
  const summary = schema.summary;

  const model = useMemo(() => {
    if (!manifest || !summary) return null;
    return buildSchemaExplorerModel(summary, manifest);
  }, [manifest, summary]);

  const isLoading = manifestQuery.isLoading || schema.isLoading;
  const hasError = (manifestQuery.isError && !manifestQuery.data) || schema.isError;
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

      {model && (counting || schema.failed > 0) && (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          {counting ? "Counting values: " : "Values counted over "}
          {schema.read} of {schema.total} papers read
          {schema.failed > 0 && `; ${schema.failed} could not be read`}.
        </p>
      )}

      {manifest && model && schema.groups && (
        <SchemaDiagram
          counting={counting}
          forms={schema.forms}
          groups={schema.groups}
          model={model}
          runId={runId}
          topicId={topicId}
          vocabulariesFailed={schema.vocabulariesFailed}
        />
      )}
    </div>
  );
};

export default TopicReviewSchema;
