import { useMemo, useState, useSyncExternalStore } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AnalysisSandbox_Kind, AnalysisSpec, Run } from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused, runEntities, runsQuery } from "@/features/extraction";
import { defaultCounts } from "./counts";
import { draftFor, type SpecChange, type SpecContent, type SpecPatch, type SpecView } from "./model";
import { SpecStore } from "./store";
import type { WriteBase, WriteOutcome } from "./write";

export const specQuery = (topicId: string, analysisSpecId: string) =>
  queryOptions({
    queryKey: ["analysis-spec", topicId, analysisSpecId],
    queryFn: () => apiClient.unsigned.getAnalysisSpec({ topicId, analysisSpecId }),
    retry: retryUnlessRefused,
  });

export type SpecSource =
  /** An exploration's spec, read at its latest revision. */
  | { topicId: string; analysisSpecId: string }
  /** A new exploration of a run in the sandbox the member chose, held in the app until its selection is complete. */
  | { topicId: string; runId: string; sandbox: AnalysisSandbox_Kind; onCreated: (spec: AnalysisSpec) => void };

/** The one place the Workbench reads and writes its `AnalysisSpec`. */
export type SpecHandle = {
  /** What the canvas renders; undefined until the spec, or the run a new exploration starts from, is read. */
  view: SpecView | undefined;
  /** The latest revision, read or written; undefined while a new exploration is held. */
  latest: AnalysisSpec | undefined;
  /** What the spec holds without a preview: the latest revision's content, or the held exploration. */
  content: SpecContent | undefined;
  /** Writes a patch over the spec without its preview, after any write still
   *  in flight, over what that one left: a new exploration is created once and
   *  then updated. Resolves once saved, held, or reread after a stale
   *  revision, or skipped when the revision it would apply to is neither the
   *  one in view when it was made nor one this tab wrote; throws any other
   *  failure. A patch that leaves the spec as it is sends nothing. */
  write: (patch: SpecChange) => Promise<WriteOutcome>;
  /** Shows a proposal applied over the spec, or, with undefined, the spec alone. */
  preview: (patch: SpecPatch | undefined) => void;
  saving: boolean;
  /** Set when a write met a newer revision and reread it, or was skipped over one; cleared by the next saved write. */
  notice: string | undefined;
  isPending: boolean;
  error: unknown;
  refetch: () => void;
};

/** What a new exploration of `run` starts from: its latest schema version, and the counts its every frame offers. */
export const newDraft = (run: Run, sandbox: AnalysisSandbox_Kind | undefined) => {
  const schemaVersion = run.frames.at(-1)?.version;
  return schemaVersion ? draftFor(run.id, schemaVersion, sandbox, defaultCounts(runEntities(run))) : undefined;
};

/** A data set the Workbench cannot open: it is not the topic's, or it has no schema yet. */
export class UnusableRun extends Error {}

export function useSpec(source: SpecSource): SpecHandle {
  const { topicId } = source;
  const id = "analysisSpecId" in source ? source.analysisSpecId : undefined;
  const runId = "runId" in source ? source.runId : undefined;
  const sandbox = "sandbox" in source ? source.sandbox : undefined;
  const queryClient = useQueryClient();
  const spec = useQuery({ ...specQuery(topicId, id ?? ""), enabled: id !== undefined });
  const runs = useQuery({ ...runsQuery(topicId), enabled: runId !== undefined });
  const [store] = useState(() => new SpecStore(apiClient.unsigned, topicId));
  const state = useSyncExternalStore(store.subscribe, store.getState);

  const run = runs.data?.find((r) => r.id === runId);
  const schemaVersion = run?.frames.at(-1)?.version;
  const read = useMemo(
    (): WriteBase | undefined =>
      id !== undefined
        ? spec.data && { spec: spec.data }
        : run && schemaVersion
          ? { draft: newDraft(run, sandbox)! }
          : undefined,
    [id, spec.data, run, schemaVersion, sandbox],
  );
  store.read(read);
  store.onWritten = (outcome) => {
    if (outcome.kind === "held") return;
    const written = outcome.kind === "stale" ? outcome.latest : outcome.spec;
    queryClient.setQueryData(specQuery(topicId, written.id).queryKey, written);
    void queryClient.invalidateQueries({ queryKey: ["analysis-specs", topicId] });
    if (outcome.kind === "created" && "onCreated" in source) source.onCreated(outcome.spec);
  };

  const base = store.base();
  const reading = id === undefined ? runs : spec;
  const unusable =
    runs.data && runId !== undefined
      ? !run
        ? new UnusableRun("This data set is not in this topic.")
        : !schemaVersion
          ? new UnusableRun("This data set has no schema yet, so it can't be explored.")
          : undefined
      : undefined;
  return {
    view: store.view(),
    latest: base && "spec" in base ? base.spec : undefined,
    content: store.content(),
    write: store.write,
    preview: store.preview,
    saving: state.saving,
    notice: state.notice,
    isPending: reading.isPending,
    error: reading.error ?? unusable,
    refetch: () => void reading.refetch(),
  };
}
