import { ApiError, type AnalysisSpec, type UnsignedClient } from "@metacensus/library-api";
import { applyPatch, contentOf, type SpecPatch } from "./model";

export type SpecApi = Pick<UnsignedClient, "getAnalysisSpec" | "createAnalysisSpec" | "updateAnalysisSpec">;

export type WriteOutcome =
  | { kind: "saved"; spec: AnalysisSpec }
  /** A newer revision was written first: the patch is not saved, and `latest` is the reread. */
  | { kind: "stale"; latest: AnalysisSpec };

const isStale = (error: unknown) =>
  error instanceof ApiError && error.status === 409 && error.failure?.code === "stale_revision";

/** Writes a patch over a revision, at that revision's `expected_revision`. `fromProposal` is the `seq` of the agent's
 *  proposal the patch applies, and 0, the member's own change, when it applies none. Any failure but a stale revision is thrown. */
export async function writeSpec(api: SpecApi, topicId: string, spec: AnalysisSpec, patch: SpecPatch, fromProposal = 0): Promise<WriteOutcome> {
  try {
    const saved = await api.updateAnalysisSpec({
      topicId,
      analysisSpecId: spec.id,
      expectedRevision: spec.revision,
      fromProposal,
      ...applyPatch(contentOf(spec), patch),
    });
    return { kind: "saved", spec: saved };
  } catch (error) {
    if (!isStale(error)) throw error;
    return { kind: "stale", latest: await api.getAnalysisSpec({ topicId, analysisSpecId: spec.id }) };
  }
}

/** What a member reads when a write is refused or fails; `lead` opens it. */
export const writeFailure = (error: unknown, lead = "The change was not saved") =>
  `${lead}: ${(error instanceof ApiError ? (error.failure?.error ?? error.message) : "the write failed").replace(/\.$/, "")}.`;
