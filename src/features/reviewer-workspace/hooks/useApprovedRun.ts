"use client";

// The run's approved version for the Data and Review views: the server's read,
// and saves that change what the version holds only once the server confirms them.

import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApprovedRun } from "@metacensus/library-api";
import {
  approvedRunQuery,
  hasApprovedVersion,
  isNotServed,
  useSelectedRun,
  removalsOf,
  saveApprovedRun,
  withoutRemovals,
  withRemovals,
  type Removal,
  type SaveOutcome,
} from "@/features/extraction";
import { useGetUserId } from "@/hooks/useGetUserId";
import { isRefusal } from "@/features/analysis/model/refusal";

export type ApprovedRunControls = {
  status: "loading" | "ready" | "error";
  /** No API serves the approved version, so its controls stay out of view. */
  unserved: boolean;
  /** The run has no seal yet, so its approved version takes no change: removal controls stay out of view. */
  unfinished: boolean;
  /** The version shown is the last one read, and reading it again has failed. */
  outOfDate: boolean;
  /** The last read was refused, which answers the same however often it is asked. */
  refused: boolean;
  /** Reads the approved version again. */
  retry: () => void;
  /** The server's read while `status` is "ready"; never a guessed version. */
  version: ApprovedRun | null;
  /** Revision 0, no approved version yet, holds every paper. */
  hasVersion: boolean;
  /** The removed papers by id. */
  removed: ReadonlyMap<string, Removal>;
  /** Takes `paperIds` out of the version with one reason, every removal held kept as read. */
  remove: (paperIds: readonly string[], reason: string) => Promise<SaveOutcome>;
  /** Puts `paperIds` back: the list without them. */
  putBack: (paperIds: readonly string[]) => Promise<SaveOutcome>;
  /** Saves `removed` whole against `expectedRevision`, as a proposal's Apply does. */
  save: (removed: Removal[], expectedRevision: number) => Promise<SaveOutcome>;
};

const NOT_READ: SaveOutcome = { ok: false, kind: "failed", error: new Error("The approved version has not been read.") };

export function useApprovedRun(topicId: string, runId: string | null): ApprovedRunControls {
  const queryClient = useQueryClient();
  const { userId } = useGetUserId();
  const id = runId ?? "";
  const query = useQuery({ ...approvedRunQuery(topicId, id), enabled: runId !== null });

  const run = useSelectedRun(topicId).data;
  const unfinished = run?.id === runId && !run.seal;
  // A query that holds a version is ready, whatever a later read did.
  const status = query.data ? "ready" : query.isPending ? "loading" : query.isError ? "error" : "ready";
  const version = status === "ready" ? (query.data ?? null) : null;
  const removed = useMemo(() => (version ? removalsOf(version) : new Map<string, Removal>()), [version]);

  const save = useCallback(
    (list: Removal[], expectedRevision: number) => saveApprovedRun(queryClient, topicId, id, expectedRevision, list),
    [queryClient, topicId, id]
  );
  const latest = useCallback(
    () => (runId ? queryClient.getQueryData(approvedRunQuery(topicId, runId).queryKey) : undefined),
    [queryClient, topicId, runId]
  );

  const remove = useCallback(
    async (paperIds: readonly string[], reason: string) => {
      const current = latest();
      if (!current || !userId) return NOT_READ;
      return save(withRemovals(current.removed, paperIds, reason, userId, new Date()), current.revision);
    },
    [latest, save, userId]
  );
  const putBack = useCallback(
    async (paperIds: readonly string[]) => {
      const current = latest();
      return current ? save(withoutRemovals(current.removed, paperIds), current.revision) : NOT_READ;
    },
    [latest, save]
  );

  // One object per change, so a consumer can memoize on it.
  return useMemo(
    () => ({
      status,
      unserved: !query.data && isNotServed(query.error),
      unfinished,
      outOfDate: query.data !== undefined && query.isError,
      refused: isRefusal(query.error),
      retry: () => void query.refetch(),
      version,
      hasVersion: version !== null && hasApprovedVersion(version),
      removed,
      remove,
      putBack,
      save,
    }),
    [status, query.error, query.data, query.refetch, unfinished, version, removed, remove, putBack, save]
  );
}
