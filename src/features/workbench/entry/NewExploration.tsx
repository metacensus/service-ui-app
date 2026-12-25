import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, Choice } from "@metacensus/library-ui";
import { isRefusal, refusal } from "@/features/analysis/model/refusal";
import { dataSetCounts, SANDBOXES, startTarget, type Sandbox } from "./model";
import { useDataSets } from "./useDataSets";

const NewExploration = ({ topicId }: { topicId: string }) => {
  const { dataSets, isPending, error, refetch } = useDataSets(topicId);
  const navigate = useNavigate();
  const [runId, setRunId] = useState<string | null>(null);
  const [sandbox, setSandbox] = useState<Sandbox>("python");

  const start = () => {
    if (runId === null) return;
    void navigate(startTarget(topicId, runId, sandbox));
  };

  return (
    <section aria-labelledby="new-exploration" className="flex flex-col gap-6">
      <PageHeader
        title={<span id="new-exploration">New exploration</span>}
        description="Choose the data to explore and the sandbox to work in."
      />
      {isPending ? (
        <LoadingState label="Loading the data sets" lines={2} />
      ) : error ? (
        <ErrorState onRetry={isRefusal(error) ? undefined : refetch}>
          {refusal(error, {
            unavailable: "Data sets are not available yet.",
            notMember: "Only this topic's members can see its data sets.",
            fallback: "The data sets could not be loaded.",
          })}
        </ErrorState>
      ) : dataSets.length === 0 ? (
        <EmptyState>
          This topic has no extraction run yet. Once its papers are extracted, the run appears here as a data set.
        </EmptyState>
      ) : (
        <>
          <Choice
            label="Data set"
            name="data-set"
            value={runId}
            visible={dataSets.length}
            onChange={setRunId}
            options={dataSets.map((dataSet) => ({
              value: dataSet.runId,
              label: dataSet.name,
              // A run with no schema yet has no fields, and nothing to explore.
              disabled: dataSet.fields === undefined,
              description:
                dataSet.fields === undefined ? "No schema yet, so it can't be explored." : dataSetCounts(dataSet) || undefined,
            }))}
          />
          <Choice
            look="segments"
            label="Sandbox"
            name="sandbox"
            value={sandbox}
            onChange={setSandbox}
            options={SANDBOXES}
            aria-describedby="sandbox-caption"
          />
          <p id="sandbox-caption" className="-mt-4 text-sm text-muted-foreground">
            Fixed for this exploration.
          </p>
          <div>
            <Button disabled={runId === null} onClick={start}>
              Start
            </Button>
          </div>
        </>
      )}
    </section>
  );
};

export default NewExploration;
