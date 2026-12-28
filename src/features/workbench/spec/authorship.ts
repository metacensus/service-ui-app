import { partChangedIn, stepParamChangedIn } from "@metacensus/library-ui";
import type { AnalysisSpec, AnalysisSpec_Part } from "@metacensus/library-api";

/** The agent's hand in a chip: the revision that last changed it, the member who used the proposal, and the revision before it, whose content says what the chip was. */
export type SetBy = { revision: number; userId: string; before: AnalysisSpec };

/** The revisions a walk back from `latest` to the floor `since` reads besides `latest`, which holds its own `changes`: `since` through the one before `latest`. None where no proposal sets a floor. */
export const needed = (latest: number, since: number | undefined): number[] =>
  since === undefined ? [] : Array.from({ length: Math.max(0, latest - since) }, (_, i) => since + i);

/** Who set the chip `(part, key)`, or with `param` the one parameter of the step `key`, when the revision that last changed it came from a proposal.
 *  `revisions` hold every revision from the floor `since`, the lowest base of any proposal, through the latest; nothing at or below the floor came from a proposal.
 *  A later edit of one parameter leaves the others' marks as they were. A revision not read yet leaves the chip unmarked for now. */
export function setBy(revisions: readonly AnalysisSpec[], since: number | undefined, part: AnalysisSpec_Part, key = "", param?: string): SetBy | undefined {
  if (since === undefined) return undefined;
  const latest = Math.max(...revisions.map((r) => r.revision));
  if (revisions.length === 0 || needed(latest + 1, since).some((n) => !revisions.some((r) => r.revision === n)) || !revisions.some((r) => r.revision === latest)) return undefined;
  const found = param === undefined ? partChangedIn(revisions, part, key) : stepParamChangedIn(revisions, key, param);
  const set = found && revisions.find((r) => r.revision === found.revision);
  if (!set || set.revision <= since || set.fromProposal === 0) return undefined;
  const before = revisions.find((r) => r.revision === set.revision - 1);
  return before && { revision: set.revision, userId: set.userId, before };
}
