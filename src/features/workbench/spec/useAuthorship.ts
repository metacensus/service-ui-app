import { useQueries } from "@tanstack/react-query";
import type { AnalysisSpec, AnalysisSpec_Part } from "@metacensus/library-api";
import { reasonOf, type ProvenanceMessage } from "@metacensus/library-ui";
import { useUsers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { memberLabel } from "../memberLabel";
import { revisionQuery } from "../shelf/queries";
import { needed, removedParams, removedSteps, setBy, withChanges, type RemovedParam, type RemovedStep, type SetBy } from "./authorship";

/** A chip the agent set: the revision, the member who used the proposal as the page names them, the revision before it, and the agent's reason where its proposal gave one. */
export type Authored = Omit<SetBy, "userId"> & { by: string; why?: string };

/** What a proposal the member used took out of the plan, as the page names who used it: the steps, and the parameters of each step the plan still holds. */
export type Removals = {
  steps: readonly (RemovedStep & { by: string })[];
  params: (step: string) => readonly (RemovedParam & { by: string })[];
};

/** What the agent set and removed in the spec. */
export type Authorship = { set: (part: AnalysisSpec_Part, key?: string, param?: string) => Authored | undefined; removed: Removals };

/** Which chips of the spec the agent set, for `marks.set`: each revision from the oldest proposal's base up to `latest` is read once, and the walks of `setBy` answer per chip, or with `param` per parameter of a step.
 *  `messages` are the thread's proposals, whose reasons `reasonOf` reads by the revision that last changed the chip.
 *  Without a proposal in the conversation (`since` undefined) nothing is read. */
export function useAuthorship(
  topicId: string,
  latest: AnalysisSpec | undefined,
  since: number | undefined,
  messages: readonly ProvenanceMessage[],
): Authorship | undefined {
  const wanted = latest ? needed(latest.revision, since) : [];
  const reads = useQueries({ queries: wanted.map((revision) => revisionQuery(topicId, latest!.id, revision)) });
  const self = useSelf();
  const users = useUsers();
  if (!latest || since === undefined) return undefined;
  const revisions = [...reads.flatMap((q) => (q.data ? [q.data] : [])), latest];
  const who = (userId: string) => (userId === self.data?.id ? "you" : memberLabel(users, userId).label);
  const set = (part: AnalysisSpec_Part, key = "", param?: string): Authored | undefined => {
    const found = setBy(revisions, since, part, key, param);
    if (!found) return undefined;
    const why = reasonOf(withChanges(revisions), messages, part, key, param);
    return { revision: found.revision, before: found.before, by: who(found.userId), ...(why ? { why } : {}) };
  };
  return {
    set,
    removed: {
      steps: removedSteps(revisions, since).map((r) => ({ ...r, by: who(r.userId) })),
      params: (step) => removedParams(revisions, since, step).map((r) => ({ ...r, by: who(r.userId) })),
    },
  };
}
