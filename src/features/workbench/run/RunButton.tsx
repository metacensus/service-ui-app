import { useState } from "react";
import { ApiError, type Analysis, type AnalysisConfirmation } from "@metacensus/library-api";
import { Button, Notice } from "@metacensus/library-ui";
import { apiClient } from "@/lib/apiClient";
import { SANDBOXES, type Sandbox } from "../entry/model";
import { NO_STUDY } from "../studies/model";
import type { Held } from "./model";
import { useSandbox } from "./useSandbox";

export type RunButtonViewProps = {
  /** The exploration's sandbox; until one is chosen there is nothing to run in. */
  sandbox: Sandbox | undefined;
  /** What keeps the confirmed revision from a run; Run waits while any holds. */
  held: readonly Held[];
  starting: boolean;
  error: string | undefined;
  onRun: () => void;
  onGoToCounts: () => void;
};

export type RunButtonProps = {
  topicId: string;
  confirmation: AnalysisConfirmation;
  held: readonly Held[];
  onStarted: (analysis: Analysis) => void;
  onGoToCounts: () => void;
};

const HELD: Record<Held, string> = {
  steps: "The plan has no steps yet. Ask the agent to add the steps to run.",
  studies: NO_STUDY,
  "left out": "Every study the spec names is left out. Put one back above, or ask the agent to propose others.",
  counts: "Counts are not set, and the run pools from counts. Choose the events and the total under Your data.",
};

/** Why a run did not start, for the member. */
export const runFailure = (error: unknown) => {
  const failure = error instanceof ApiError ? error.failure : undefined;
  if (failure?.code === "unconfirmed") return "This revision is no longer confirmed. Confirm the studies again to run them.";
  if (failure?.code === "analysis_invalid" && failure.error) return `The run could not start: ${failure.error.replace(/\.$/, "")}.`;
  return "The run could not start. Try again.";
};

/** Starts an analysis of the confirmed revision in `sandbox`. */
export const startRun = (confirmation: AnalysisConfirmation, sandbox: Sandbox): Promise<Analysis> =>
  apiClient.unsigned.createAnalysis({
    topicId: confirmation.topicId,
    analysisSpecId: confirmation.analysisSpecId,
    specRevision: confirmation.revision,
    sandbox: SANDBOXES.find((s) => s.value === sandbox)!.kind,
  });

/** The studies' foot once they are confirmed: **Run**, with why it cannot run yet or why it did not start. */
export function RunButtonView({ sandbox, held, starting, error, onRun, onGoToCounts }: RunButtonViewProps) {
  return (
    <div className="flex flex-col items-start gap-2 border-t border-(--mc-hairline) pt-4">
      <Button disabled={starting || sandbox === undefined || held.length > 0} onClick={onRun}>
        Run
      </Button>
      {sandbox === undefined && <p className="text-sm">Choose a sandbox in the chat's header to run the studies.</p>}
      {held.map((reason) => (
        <p key={reason} className="flex flex-wrap items-center gap-2 text-sm">
          {HELD[reason]}
          {reason === "counts" && (
            <Button variant="text" size="compact" onClick={onGoToCounts}>
              Go to Counts
            </Button>
          )}
        </p>
      ))}
      {error && <Notice tone="problem">{error}</Notice>}
    </div>
  );
}

/** **Run** starts an analysis of the confirmed revision in the exploration's sandbox. */
export function RunButton({ topicId, confirmation, held, onStarted, onGoToCounts }: RunButtonProps) {
  const sandbox = useSandbox(topicId, confirmation.analysisSpecId);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();

  const run = async () => {
    if (sandbox === undefined || held.length > 0) return;
    setStarting(true);
    setError(undefined);
    try {
      onStarted(await startRun(confirmation, sandbox));
    } catch (caught) {
      setError(runFailure(caught));
    } finally {
      setStarting(false);
    }
  };

  return (
    <RunButtonView sandbox={sandbox} held={held} starting={starting} error={error} onRun={() => void run()} onGoToCounts={onGoToCounts} />
  );
}
