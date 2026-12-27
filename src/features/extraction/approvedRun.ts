import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { ApiError, Provenance_Act, type ApprovedRun, type ApprovedRun_Removal, type Provenance, type UnsignedClient } from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused } from "./runQueries";

/** The run's latest approved version; revision 0 where no member has saved one. */
export const approvedRunQuery = (topicId: string, runId: string) =>
  queryOptions({
    queryKey: ["approved-run", topicId, runId],
    queryFn: () => apiClient.unsigned.getApprovedRun({ topicId, runId }),
    retry: (count, error) => !isNotServed(error) && retryUnlessRefused(count, error),
  });

/** The approved version's routes are not served: a 501. A 503 is an error to retry, never a silent fall back to every paper. */
export const isNotServed = (error: unknown): boolean => error instanceof ApiError && error.status === 501;

/** A save the API refused because the run has no seal: 422 `incomplete`. */
export const isUnfinished = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 422 && error.failure?.code === "incomplete";

/** 422 `seal_unverified`: the run's seal no longer verifies. */
export const isSealBroken = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 422 && error.failure?.code === "seal_unverified";

/** 422 `invalid_content`: the save names a paper the run did not extract. */
export const isUnknownPaper = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 422 && error.failure?.code === "invalid_content";

/** A paper taken out of the run's approved version, as the API holds it. */
export type Removal = ApprovedRun_Removal;

/** Revision 0 is no approved version yet: every paper is in. */
export const hasApprovedVersion = (run: Pick<ApprovedRun, "revision">): boolean => run.revision >= 1;

export const removalsOf = (run: Pick<ApprovedRun, "removed">): ReadonlyMap<string, Removal> =>
  new Map(run.removed.map((removal) => [removal.paperId, removal]));

/** How many of `paperIds` the approved version holds. */
export const approvedCount = (removed: ReadonlyMap<string, Removal>, paperIds: readonly string[]): number =>
  paperIds.filter((id) => !removed.has(id)).length;

/** The member's own act, as a judgment records one. */
export const confirmedAct = (userId: string, now: Date): Provenance => ({
  producer: { userId, runId: "", role: "", tool: "" },
  act: Provenance_Act.Confirmed,
  method: "read",
  note: "",
  time: now.toISOString(),
});

/** The typed reason as saved: each run of control characters becomes one space, then trimmed. */
export const cleanReason = (typed: string): string => typed.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

/**
 * The whole list after `paperIds` leave the approved version for one reason:
 * every removal already held comes first, byte for byte, with its acts, then
 * each newly removed paper with the member's one `Confirmed` act.
 */
export function withRemovals(
  held: readonly Removal[],
  paperIds: readonly string[],
  why: string,
  userId: string,
  now: Date
): Removal[] {
  const heldIds = new Set(held.map((removal) => removal.paperId));
  const added = [...new Set(paperIds)]
    .filter((id) => !heldIds.has(id))
    .map((paperId): Removal => ({ paperId, why, acts: [confirmedAct(userId, now)] }));
  return [...held, ...added];
}

/** The whole list without `paperIds`; every other removal stays as read. */
export function withoutRemovals(held: readonly Removal[], paperIds: readonly string[]): Removal[] {
  const putBack = new Set(paperIds);
  return held.filter((removal) => !putBack.has(removal.paperId));
}

export type RemovalDetail = {
  why: string;
  /** The member who confirmed it; none when no `Confirmed` act is recorded. */
  by?: string;
  at?: string;
  /** An agent suggested it before the member confirmed it. */
  suggested: boolean;
};

/** Who removed a paper, when and why, from its acts: the member's last `Confirmed`, an earlier `Produced` the agent's. */
export function removalDetail(removal: Removal): RemovalDetail {
  const at = removal.acts.map((act) => act.act).lastIndexOf(Provenance_Act.Confirmed);
  const act = removal.acts[at];
  return {
    why: removal.why,
    by: act?.producer?.userId,
    at: act?.time,
    suggested: removal.acts.slice(0, Math.max(at, 0)).some((earlier) => earlier.act === Provenance_Act.Produced),
  };
}

/** A save the API refused because the version moved: 409 `stale_revision`. */
export const isStale = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 409 && error.failure?.code === "stale_revision";

/** What a save came to. A stale one carries the latest version, read again. */
export type SaveOutcome =
  | { ok: true; run: ApprovedRun }
  | { ok: false; kind: "stale"; latest: ApprovedRun | null }
  | { ok: false; kind: "failed"; error: unknown };

/** What a refused save was for, which decides what its message says to do next. */
export type SaveAction = "remove" | "putBack" | "apply";

const AFTER_STALE: Record<SaveAction, string> = {
  remove: " Your reason and selection are kept: save again to apply them to it.",
  putBack: " Check the paper, then put it back again if it is still removed.",
  apply: " The agent's suggestion was made against an older version, so it is not applied.",
};

/** Who changed the version a save found moved, and to which revision. */
export function staleMessage(latest: ApprovedRun | null, nameOf: (userId: string) => string, action: SaveAction = "remove"): string {
  const who = latest?.userId ? nameOf(latest.userId) : "Another member";
  return `${who} saved a newer approved version${latest ? ` (revision ${latest.revision})` : ""}. ${latest ? "The list now shows it." : "The list could not be read again."}${AFTER_STALE[action]}`;
}

const FAILED_SAVE: Record<SaveAction, string> = {
  remove: "That save didn’t go through, or its answer was lost. Your reason and selection are kept: save again.",
  putBack: "That save didn’t go through, or its answer was lost. Try again.",
  apply: "That save didn’t go through, or its answer was lost. Try again.",
};

export const UNSEALED_MESSAGE = "Only a finished, sealed run can have an approved version, and this run isn’t sealed. Choose another run.";

export const SEAL_BROKEN_MESSAGE = "This run’s records have changed since it was sealed, so it can’t have an approved version. Choose another run.";

export const UNKNOWN_PAPER_MESSAGE = "A paper in that save isn’t one this run extracted, so nothing changed. Reload the page to see the run’s papers.";

export const saveFailedMessage = (
  outcome: Extract<SaveOutcome, { ok: false }>,
  nameOf: (userId: string) => string,
  action: SaveAction = "remove"
): string => {
  if (outcome.kind === "stale") return staleMessage(outcome.latest, nameOf, action);
  if (isUnfinished(outcome.error)) return UNSEALED_MESSAGE;
  if (isSealBroken(outcome.error)) return SEAL_BROKEN_MESSAGE;
  if (isUnknownPaper(outcome.error)) return UNKNOWN_PAPER_MESSAGE;
  return FAILED_SAVE[action];
};

/** Both lists remove the same papers for the same reasons, whoever confirmed them. */
export const sameRemovals = (a: readonly Removal[], b: readonly Removal[]): boolean =>
  a.length === b.length && a.every((removal) => b.some((other) => other.paperId === removal.paperId && other.why === removal.why));

/** A save that may have landed before its answer was lost: a 5xx, or no answer at all. A 4xx was refused. */
const mayHaveLanded = (error: unknown): boolean => !(error instanceof ApiError) || error.status >= 500;

/**
 * Saves `removed`, the whole list, as the revision after `expectedRevision`. A
 * save that fails reads the latest version again, which the query then holds.
 * Where the save may have landed, and that version has moved past
 * `expectedRevision` to list the same removals, the save's answer was lost and
 * the change is saved.
 */
export async function saveApprovedRun(
  queryClient: QueryClient,
  topicId: string,
  runId: string,
  expectedRevision: number,
  removed: Removal[],
  api: Pick<UnsignedClient, "updateApprovedRun"> = apiClient.unsigned
): Promise<SaveOutcome> {
  const { queryKey } = approvedRunQuery(topicId, runId);
  try {
    const run = await api.updateApprovedRun({ topicId, runId, expectedRevision, removed });
    queryClient.setQueryData(queryKey, run);
    return { ok: true, run };
  } catch (error) {
    const latest = await queryClient.fetchQuery({ ...approvedRunQuery(topicId, runId), staleTime: 0, retry: false }).catch(() => null);
    if (isStale(error)) return { ok: false, kind: "stale", latest };
    if (mayHaveLanded(error) && latest && latest.revision > expectedRevision && sameRemovals(latest.removed, removed)) return { ok: true, run: latest };
    return { ok: false, kind: "failed", error };
  }
}

export const BLANK_REASON_MESSAGE = "Give a reason before saving — nothing changed.";
