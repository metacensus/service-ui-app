import { ApiError, type AnalysisSpec, type UnsignedClient } from "@metacensus/library-api";
import { applyPatch, contentOf, isComplete, type SpecContent, type SpecPatch } from "./model";

export type SpecApi = Pick<UnsignedClient, "getAnalysisSpec" | "createAnalysisSpec" | "updateAnalysisSpec">;

/** What a write is applied to: the latest revision, or a new exploration held in the app. */
export type WriteBase = { spec: AnalysisSpec } | { draft: SpecContent };

export type WriteOutcome =
  /** A new exploration whose selection is not complete yet stays in the app. */
  | { kind: "held"; draft: SpecContent }
  /** The first complete selection, created as revision 1. */
  | { kind: "created"; spec: AnalysisSpec }
  | { kind: "saved"; spec: AnalysisSpec }
  /** A newer revision was written first: the patch is not saved, and `latest` is the reread. */
  | { kind: "stale"; latest: AnalysisSpec };

const isStale = (error: unknown) =>
  error instanceof ApiError && error.status === 409 && error.failure?.code === "stale_revision";

/** Writes a patch: over a held exploration, it creates the spec once the
 *  selection is complete; over a revision, it updates at that revision's
 *  `expected_revision`. Any failure but a stale revision is thrown. */
export async function writeSpec(api: SpecApi, topicId: string, base: WriteBase, patch: SpecPatch): Promise<WriteOutcome> {
  if ("draft" in base) {
    const draft = applyPatch(base.draft, patch);
    if (!isComplete(draft)) return { kind: "held", draft };
    return { kind: "created", spec: await api.createAnalysisSpec({ topicId, ...draft }) };
  }
  const { spec } = base;
  try {
    // The pin types `fromProposal` as required; the request omits it, as servers older than library-api 0.67 refuse it.
    const saved = await api.updateAnalysisSpec({
      topicId,
      analysisSpecId: spec.id,
      expectedRevision: spec.revision,
      ...applyPatch(contentOf(spec), patch),
    } as Parameters<SpecApi["updateAnalysisSpec"]>[0]);
    return { kind: "saved", spec: saved };
  } catch (error) {
    if (!isStale(error)) throw error;
    return { kind: "stale", latest: await api.getAnalysisSpec({ topicId, analysisSpecId: spec.id }) };
  }
}

/** What a member reads when a write is refused or fails. */
export const writeFailure = (error: unknown) =>
  `The change was not saved: ${(error instanceof ApiError ? (error.failure?.error ?? error.message) : "the write failed").replace(/\.$/, "")}.`;
