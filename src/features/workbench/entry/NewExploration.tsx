import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button, EmptyState, ErrorState, LoadingState, Notice, PageHeader, Choice } from "@metacensus/library-ui";
import { isRefusal, refusal } from "@/features/analysis/model/refusal";
import { useCreateSpec } from "../spec/useSpec";
import { writeFailure } from "../spec/write";
import { dataSetCounts, SANDBOXES, specTarget, startContent, type Sandbox } from "./model";
import { useDataSets } from "./useDataSets";

const NewExploration = ({ topicId }: { topicId: string }) => {
  const { dataSets, isPending, isFetching, error, refetch } = useDataSets(topicId);
  const navigate = useNavigate();
  const [runId, setRunId] = useState<string | null>(null);
  const [sandbox, setSandbox] = useState<Sandbox>("python");

  const create = useCreateSpec(topicId);

  // The spec is created at once, with the question's parts unset, and the Workbench opens at its id.
  const start = () => {
    const dataSet = dataSets.find((d) => d.runId === runId);
    if (!dataSet || create.isPending) return;
    create.mutate(startContent(dataSet, sandbox), {
      onSuccess: (spec) => void navigate(specTarget(topicId, spec.id)),
    });
  };

  return (
    <section aria-labelledby="new-exploration" className="flex flex-col gap-6">
      <PageHeader
        title={<span id="new-exploration">New exploration</span>}
        description="Choose the data to explore and the sandbox to work in."
      />
      <LoadingState label="Loading the data sets" count={2} loading={isPending || isFetching}>
        {!isPending &&
          (error ? (
            <ErrorState onRetry={isRefusal(error) ? undefined : refetch}>
              {refusal(error, {
                unavailable: "Data sets are not available yet.",
                notMember: "Only this topic's members can see its data sets.",
                fallback: "The data sets could not be loaded.",
              })}
            </ErrorState>
          ) : dataSets.length === 0 ? (
            <EmptyState title="This topic has no extraction run yet.">
              Once its papers are extracted, the run appears here as a data set.
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-6">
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
                <Button disabled={runId === null || create.isPending} onClick={start}>
                  Start
                </Button>
              </div>
              {create.error && <Notice tone="problem" role="alert">{writeFailure(create.error, "The exploration was not created")}</Notice>}
            </div>
          ))}
      </LoadingState>
    </section>
  );
};

export default NewExploration;
