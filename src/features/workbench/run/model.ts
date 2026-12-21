import type { AnalysisSpec } from "@metacensus/library-api";
import type { SpecContent } from "../spec/model";
import { remaining } from "../studies/model";

/** Why a revision cannot run. */
export type Held = "steps" | "studies" | "left out" | "counts";

/** What holds a revision back from a run. The worker pools only from counts,
 *  and only from the studies the spec names and leaves in, so a revision
 *  missing either is refused however its preview reads. */
export function heldOf({ plan, comparability, selection }: AnalysisSpec | SpecContent): Held[] {
  const held: Held[] = [];
  if (plan.length === 0) held.push("steps");
  if (!comparability || remaining(comparability).length === 0) held.push(comparability?.studies.length ? "left out" : "studies");
  if (!selection?.counts?.events || !selection.counts.total) held.push("counts");
  return held;
}
