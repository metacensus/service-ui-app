import { ApiError, type AnalysisConfirmation, type AnalysisSpec_Part, type AnalysisSpec, type UnsignedClient } from "@metacensus/library-api";
import { contentOf, missingParts } from "../spec/model";
import { PART_NAMES } from "../spec/parts";

export const CONFIRM_STALE_NOTICE =
  "This exploration has a newer revision, shown now. The studies were not confirmed: read them again and confirm this revision.";

export type ConfirmApi = Pick<UnsignedClient, "setAnalysisConfirmation" | "getAnalysisSpec">;

export type ConfirmOutcome =
  | { kind: "confirmed"; confirmation: AnalysisConfirmation }
  /** A newer revision was written first: nothing is confirmed, and `latest` is the reread. */
  | { kind: "stale"; latest: AnalysisSpec };

/** Confirms the spec's revision as read. A 409 `stale_revision` rereads the spec; any other failure is thrown. */
export async function confirmRevision(api: ConfirmApi, spec: AnalysisSpec): Promise<ConfirmOutcome> {
  try {
    return {
      kind: "confirmed",
      confirmation: await api.setAnalysisConfirmation({ topicId: spec.topicId, analysisSpecId: spec.id, revision: spec.revision }),
    };
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 409 && error.failure?.code === "stale_revision")) throw error;
    return { kind: "stale", latest: await api.getAnalysisSpec({ topicId: spec.topicId, analysisSpecId: spec.id }) };
  }
}

const READY = "The studies can't be confirmed until the question is complete";

const names = (parts: readonly AnalysisSpec_Part[]) => {
  const named = parts.map((part) => PART_NAMES[part]);
  return named.length < 2 ? named.join("") : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
};

/** What a member reads when a confirmation is refused or fails. A 422 `incomplete` names the parts of the revision held that are unset. */
export const confirmFailure = (error: unknown, spec: AnalysisSpec): string => {
  if (!(error instanceof ApiError && error.status === 422 && error.failure?.code === "incomplete"))
    return "The studies could not be confirmed. Try again.";
  const missing = missingParts(contentOf(spec));
  return missing.length === 0 ? `${READY}.` : `${READY}: set its ${names(missing)} under Your data.`;
};
