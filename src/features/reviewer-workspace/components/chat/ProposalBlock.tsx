"use client";

// An agent's proposal against the approved version now held, with the one click that saves it.

import { useRef, useState } from "react";
import { Button, ChatBlock, Notice, counted } from "@metacensus/library-ui";
import type { RunChatMessage_Proposal } from "@metacensus/library-api";
import type { ApprovedRunControls } from "../../hooks/useApprovedRun";
import { proposalChanges, proposalState } from "../../model/runChat";
import { UNSEALED_MESSAGE } from "@/features/extraction";
import { removedBy } from "../approved/RemovedPaper";

export function ProposalBlock({
  proposal,
  approved,
  titleFor,
  nameOf,
  canApply,
  onApply,
}: {
  proposal: RunChatMessage_Proposal;
  approved: ApprovedRunControls;
  titleFor: (paperId: string) => string;
  nameOf: (userId: string) => string;
  /** Whether the member can be named as the one confirming. */
  canApply: boolean;
  /** Saves it; resolves to the message when the save did not go through. */
  onApply: () => Promise<string | null>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pressed = useRef(false);
  const run = approved.version;
  if (!run) return null;
  const state = proposalState(proposal, run);
  const changes = proposalChanges(proposal, run.removed);

  async function apply() {
    if (pressed.current) return;
    pressed.current = true;
    setPending(true);
    setError(null);
    setError(await onApply());
    pressed.current = false;
    setPending(false);
  }

  return (
    <ChatBlock edge="agent" title="Proposed change to the approved version">
      {state !== "stale" && changes.removed.length > 0 && (
        <section aria-label="Papers to remove">
          <h4 className="font-semibold">Remove {counted(changes.removed.length, "paper")}</h4>
          <ul className="mt-1 list-disc pl-5">
            {changes.removed.map((removal) => (
              <li key={removal.paperId}>
                <span className="font-medium">{titleFor(removal.paperId)}</span>: {removal.why}
                {removal.changed && <span className="text-muted-foreground"> (already removed; the agent gives a new reason)</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {state !== "stale" && changes.putBack.length > 0 && (
        <section aria-label="Papers to put back" className="mt-2">
          <h4 className="font-semibold">Put back {counted(changes.putBack.length, "paper")}</h4>
          <ul className="mt-1 list-disc pl-5">
            {changes.putBack.map((removal) => (
              <li key={removal.paperId}>
                <span className="font-medium">{titleFor(removal.paperId)}</span>
                <span className="block text-xs text-muted-foreground">
                  {removedBy(removal, nameOf)} Reason: {removal.why}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {state === "open" && approved.unfinished && <p className="mt-3 text-xs text-muted-foreground">{UNSEALED_MESSAGE}</p>}
      {state === "open" && !approved.unfinished && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" size="compact" aria-busy={pending} aria-disabled={pending || !canApply} onClick={() => canApply && void apply()}>
            Apply
          </Button>
          <span className="text-xs text-muted-foreground">Nothing changes until you apply it.</span>
        </div>
      )}
      {state === "stale" && (
        <p className="mt-3 text-xs text-muted-foreground" data-testid="proposal-stale">
          The approved version has changed since the agent made this suggestion, so it is not offered here. Ask the agent again if you still want it.
        </p>
      )}
      {state === "applied" && <p className="mt-3 text-xs text-muted-foreground">Applied.</p>}
      {state === "unchanged" && <p className="mt-3 text-xs text-muted-foreground">The approved version already holds this.</p>}
      <div role="alert" className="mt-2">
        {error && <Notice tone="problem">{error}</Notice>}
      </div>
    </ChatBlock>
  );
}
