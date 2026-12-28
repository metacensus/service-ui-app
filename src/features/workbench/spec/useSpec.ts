import { useState, useSyncExternalStore } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AnalysisSpec } from "@metacensus/library-api";
import { apiClient } from "@/lib/apiClient";
import { retryUnlessRefused } from "@/features/extraction";
import type { SpecChange, SpecContent, SpecPatch, SpecView } from "./model";
import { SpecStore } from "./store";
import type { WriteOutcome } from "./write";

export const specQuery = (topicId: string, analysisSpecId: string) =>
  queryOptions({
    queryKey: ["analysis-spec", topicId, analysisSpecId],
    queryFn: () => apiClient.unsigned.getAnalysisSpec({ topicId, analysisSpecId }),
    retry: retryUnlessRefused,
  });

/** An exploration's spec, read at its latest revision. */
export type SpecSource = { topicId: string; analysisSpecId: string };

/** The one place the Workbench reads and writes its `AnalysisSpec`. */
export type SpecHandle = {
  /** What the canvas renders; undefined until the spec is read. */
  view: SpecView | undefined;
  /** The latest revision, read or written; undefined until it is read. */
  latest: AnalysisSpec | undefined;
  /** What the spec holds without a preview: the latest revision's content. */
  content: SpecContent | undefined;
  /** Writes a patch over the spec without its preview, after any write still
   *  in flight, over what that one left. Resolves once saved, or reread after a stale
   *  revision, or skipped when the revision it would apply to is neither the
   *  one in view when it was made nor one this tab wrote; throws any other
   *  failure. A patch that leaves the spec as it is sends nothing. `fromProposal`
   *  is the `seq` of the agent's proposal the patch applies; only a proposal's
   *  Apply passes one. */
  write: (patch: SpecChange, fromProposal?: number) => Promise<WriteOutcome>;
  /** Shows a proposal applied over the spec, or, with undefined, the spec alone. */
  preview: (patch: SpecPatch | undefined) => void;
  saving: boolean;
  /** Set when a write met a newer revision and reread it, or was skipped over one; cleared by the next saved write. */
  notice: string | undefined;
  isPending: boolean;
  error: unknown;
  refetch: () => void;
};

export function useSpec({ topicId, analysisSpecId }: SpecSource): SpecHandle {
  const queryClient = useQueryClient();
  const spec = useQuery(specQuery(topicId, analysisSpecId));
  const [store] = useState(() => new SpecStore(apiClient.unsigned, topicId));
  const state = useSyncExternalStore(store.subscribe, store.getState);

  store.read(spec.data);
  store.onWritten = (outcome) => {
    const written = outcome.kind === "stale" ? outcome.latest : outcome.spec;
    queryClient.setQueryData(specQuery(topicId, written.id).queryKey, written);
    void queryClient.invalidateQueries({ queryKey: ["analysis-specs", topicId] });
  };

  return {
    view: store.view(),
    latest: store.base(),
    content: store.content(),
    write: store.write,
    preview: store.preview,
    saving: state.saving,
    notice: state.notice,
    isPending: spec.isPending,
    error: spec.error,
    refetch: () => void spec.refetch(),
  };
}

/** Creates an exploration of a run from Start, as revision 1 with whatever of its question is set: caches the spec it returns and refreshes the explorations list. */
export function useCreateSpec(topicId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: SpecContent) => apiClient.unsigned.createAnalysisSpec({ topicId, ...content }),
    onSuccess: (spec) => {
      queryClient.setQueryData(specQuery(topicId, spec.id).queryKey, spec);
      void queryClient.invalidateQueries({ queryKey: ["analysis-specs", topicId] });
    },
  });
}
