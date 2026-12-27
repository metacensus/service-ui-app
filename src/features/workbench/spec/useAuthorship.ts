import { useQueries } from "@tanstack/react-query";
import type { AnalysisSpec, AnalysisSpec_Part } from "@metacensus/library-api";
import { useUsers } from "@/features/members";
import { useSelf } from "@/hooks/useGetUserId";
import { memberLabel } from "../memberLabel";
import { revisionQuery } from "../shelf/revisions";
import { needed, setBy, type SetBy } from "./authorship";

/** A chip the agent set: the revision, the member who used the proposal as the page names them, and the revision before it. */
export type Authored = Omit<SetBy, "userId"> & { by: string };

/** Which chips of the spec the agent set, for `marks.set`: each revision from the oldest proposal's base up to `latest` is read once, and the walk of `setBy` answers per chip.
 *  Without a proposal in the conversation (`since` undefined) nothing is read. */
export function useAuthorship(topicId: string, latest: AnalysisSpec | undefined, since: number | undefined): ((part: AnalysisSpec_Part, key?: string) => Authored | undefined) | undefined {
  const wanted = latest ? needed(latest.revision, since) : [];
  const reads = useQueries({ queries: wanted.map((revision) => revisionQuery(topicId, latest!.id, revision)) });
  const self = useSelf();
  const users = useUsers();
  if (!latest || since === undefined) return undefined;
  const read = new Map(reads.flatMap((q) => (q.data ? [[q.data.revision, q.data] as const] : [])));
  return (part, key = "") => {
    const set = setBy(latest, read, since, part, key);
    return set && { revision: set.revision, before: set.before, by: set.userId === self.data?.id ? "you" : memberLabel(users, set.userId).label };
  };
}
