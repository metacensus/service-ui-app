import { useQueries } from "@tanstack/react-query";
import type { AnalysisSpec, AnalysisSpec_Part } from "@metacensus/library-api";
import { reasonOf, type ProvenanceMessage } from "@metacensus/library-ui";
import { useUsers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { memberLabel } from "../memberLabel";
import { revisionQuery } from "../shelf/revisions";
import { needed, setBy, type SetBy } from "./authorship";

/** A chip the agent set: the revision, the member who used the proposal as the page names them, the revision before it, and the agent's reason where its proposal gave one. */
export type Authored = Omit<SetBy, "userId"> & { by: string; why?: string };

/** Which chips of the spec the agent set, for `marks.set`: each revision from the oldest proposal's base up to `latest` is read once, and the walks of `setBy` answer per chip, or with `param` per parameter of a step.
 *  `messages` are the thread's proposals, whose reasons `reasonOf` reads by the revision that last changed the chip.
 *  Without a proposal in the conversation (`since` undefined) nothing is read. */
export function useAuthorship(
  topicId: string,
  latest: AnalysisSpec | undefined,
  since: number | undefined,
  messages: readonly ProvenanceMessage[],
): ((part: AnalysisSpec_Part, key?: string, param?: string) => Authored | undefined) | undefined {
  const wanted = latest ? needed(latest.revision, since) : [];
  const reads = useQueries({ queries: wanted.map((revision) => revisionQuery(topicId, latest!.id, revision)) });
  const self = useSelf();
  const users = useUsers();
  if (!latest || since === undefined) return undefined;
  const revisions = [...reads.flatMap((q) => (q.data ? [q.data] : [])), latest];
  return (part, key = "", param) => {
    const set = setBy(revisions, since, part, key, param);
    if (!set) return undefined;
    const why = reasonOf(revisions, messages, part, key, param);
    return { revision: set.revision, before: set.before, by: set.userId === self.data?.id ? "you" : memberLabel(users, set.userId).label, ...(why ? { why } : {}) };
  };
}
