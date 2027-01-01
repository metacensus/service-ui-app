import { ErrorState, LoadingState, Notice } from "@metacensus/library-ui";
import type { ReactNode } from "react";
import { useWithheld } from "../hooks/useWithheld";
import { openQuestions, withheldReason } from "../model/evidenceQuestion";

/** Its children while no paper of the topic is withheld from the caller; otherwise the gate's loading, its error with retry, or the reason over every open question withholding a paper. For a view that reads across the run's papers. */
export default function UnlessWithheld({ topicId, children }: { topicId: string; children: ReactNode }) {
  const gate = useWithheld(topicId);
  return (
    <LoadingState label="Loading the run's results" count={2} loading={gate.isPending || gate.isFetching}>
      {!gate.isPending && <Gated gate={gate}>{children}</Gated>}
    </LoadingState>
  );
}

function Gated({ gate, children }: { gate: ReturnType<typeof useWithheld>; children: ReactNode }) {
  if (gate.error || !gate.withheld) return <ErrorState onRetry={gate.retry}>The run&rsquo;s results could not be loaded.</ErrorState>;
  if (gate.withheld.size > 0) return <Notice tone="info">{withheldReason(openQuestions(gate.withheld))}</Notice>;
  return <>{children}</>;
}
