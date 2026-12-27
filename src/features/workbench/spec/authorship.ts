import type { AnalysisSpec, AnalysisSpec_Part } from "@metacensus/library-api";

/** The agent's hand in a chip: the revision that last changed it, the member who used the proposal, and the revision before it, whose content says what the chip was. */
export type SetBy = { revision: number; userId: string; before: AnalysisSpec };

/** The revisions a walk back from `latest` to the floor `since` reads besides `latest`, which holds its own `changes`: `since` through the one before `latest`. None where no proposal sets a floor. */
export const needed = (latest: number, since: number | undefined): number[] =>
  since === undefined ? [] : Array.from({ length: Math.max(0, latest - since) }, (_, i) => since + i);

/** Whether a change of the revision is the slot's, keyed as `AnalysisSpec.Change` keys it. */
const holds = ({ changes }: AnalysisSpec, part: AnalysisSpec_Part, key: string) => changes.some((c) => c.part === part && c.key === key);

/** Who set the chip `(part, key)`, when the revision that last changed it came from a proposal: the first revision, from `latest` down, whose `changes` hold the slot.
 *  Nothing above the floor `since`, the lowest base of any proposal, came from a proposal, so the walk ends there.
 *  A revision not read yet leaves the chip unmarked for now. */
export function setBy(latest: AnalysisSpec, read: ReadonlyMap<number, AnalysisSpec>, since: number | undefined, part: AnalysisSpec_Part, key = ""): SetBy | undefined {
  if (since === undefined) return undefined;
  for (let revision = latest.revision; revision > since; revision--) {
    const spec = revision === latest.revision ? latest : read.get(revision);
    if (!spec) return undefined;
    if (!holds(spec, part, key)) continue;
    const before = read.get(revision - 1);
    return spec.fromProposal !== 0 && before ? { revision, userId: spec.userId, before } : undefined;
  }
  return undefined;
}
