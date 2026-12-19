import type { ApprovedRun, RunChatMessage_Proposal } from "@metacensus/library-api";
import { confirmedAct, sameRemovals, type Removal } from "@/features/extraction";

const same = (a: Removal | undefined, b: Removal) => a !== undefined && JSON.stringify(a) === JSON.stringify(b);

export type ProposalChanges = {
  /** Papers the proposal takes out, each with the agent's reason; `changed` where the paper is already out with another. */
  removed: (Removal & { changed: boolean })[];
  /** Papers the proposal puts back: held now, absent from it. */
  putBack: Removal[];
};

/** A proposal is the whole list: what it changes against the version now held. */
export function proposalChanges(proposal: RunChatMessage_Proposal, held: readonly Removal[]): ProposalChanges {
  const heldBy = new Map(held.map((removal) => [removal.paperId, removal]));
  const proposed = new Set(proposal.removed.map((removal) => removal.paperId));
  return {
    removed: proposal.removed
      .filter((removal) => !same(heldBy.get(removal.paperId), removal))
      .map((removal) => ({ ...removal, changed: heldBy.has(removal.paperId) })),
    putBack: held.filter((removal) => !proposed.has(removal.paperId)),
  };
}

/** Where a proposal stands against the approved version. */
export type ProposalState =
  /** Its base is the latest revision and it changes something: Apply is offered. */
  | "open"
  /** Its base is the latest revision and it changes nothing. */
  | "unchanged"
  /** The version it was made against has moved on. */
  | "stale"
  /** The version now holds exactly what it proposes. */
  | "applied";

export function proposalState(proposal: RunChatMessage_Proposal, run: Pick<ApprovedRun, "revision" | "removed">): ProposalState {
  if (proposal.baseRevision !== run.revision) {
    return run.revision === proposal.baseRevision + 1 && sameRemovals(proposal.removed, run.removed) ? "applied" : "stale";
  }
  const changes = proposalChanges(proposal, run.removed);
  return changes.removed.length === 0 && changes.putBack.length === 0 ? "unchanged" : "open";
}

/**
 * The list Apply saves: the removals held and kept come first, untouched, then
 * each paper the proposal removes with the member's `Confirmed` act after the
 * agent's `Produced` one. A held removal the proposal leaves out is put back.
 */
export function appliedList(proposal: RunChatMessage_Proposal, held: readonly Removal[], userId: string, now: Date): Removal[] {
  const heldBy = new Map(held.map((removal) => [removal.paperId, removal]));
  const kept = proposal.removed.flatMap((removal) => (same(heldBy.get(removal.paperId), removal) ? [heldBy.get(removal.paperId)!] : []));
  const added = proposal.removed
    .filter((removal) => !same(heldBy.get(removal.paperId), removal))
    .map((removal): Removal => ({ ...removal, acts: [...removal.acts, confirmedAct(userId, now)] }));
  const order = new Map(held.map((removal, i) => [removal.paperId, i]));
  return [...kept.sort((a, b) => order.get(a.paperId)! - order.get(b.paperId)!), ...added];
}
