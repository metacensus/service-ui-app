import { partChangedIn, specChanges, stepParamChangedIn } from "@metacensus/library-ui";
import { AnalysisSpec_Part, type AnalysisSpec, type AnalysisStep } from "@metacensus/library-api";

/** The agent's hand in a chip: the revision that last changed it, the member who used the proposal, and the revision before it, whose content says what the chip was. */
export type SetBy = { revision: number; userId: string; before: AnalysisSpec };

/** The revisions a walk back from `latest` to the floor `since` reads besides `latest`: `since` through the one before `latest`, each revision's changes reckoned against the one before it. None where no proposal sets a floor. */
export const needed = (latest: number, since: number | undefined): number[] =>
  since === undefined ? [] : Array.from({ length: Math.max(0, latest - since) }, (_, i) => since + i);

/** The revisions as the walks read them, each with what it changes from the one before it as `specChanges` reckons it, and none where that one is not held. */
export const withChanges = (revisions: readonly AnalysisSpec[]) =>
  revisions.map((r) => ({ ...r, changes: specChanges(revisions.find((b) => b.revision === r.revision - 1), r) }));

/** Who set the chip `(part, key)`, or with `param` the one parameter of the step `key`, when the revision that last changed it came from a proposal.
 *  `revisions` hold every revision from the floor `since`, the lowest base of any proposal, through the latest; nothing at or below the floor came from a proposal.
 *  A later edit of one parameter leaves the others' marks as they were. A revision not read yet leaves the chip unmarked for now. */
export function setBy(revisions: readonly AnalysisSpec[], since: number | undefined, part: AnalysisSpec_Part, key = "", param?: string): SetBy | undefined {
  if (since === undefined) return undefined;
  const latest = Math.max(...revisions.map((r) => r.revision));
  if (revisions.length === 0 || needed(latest + 1, since).some((n) => !revisions.some((r) => r.revision === n)) || !revisions.some((r) => r.revision === latest)) return undefined;
  const walked = withChanges(revisions);
  const found = param === undefined ? partChangedIn(walked, part, key) : stepParamChangedIn(walked, key, param);
  const set = found && revisions.find((r) => r.revision === found.revision);
  if (!set || set.revision <= since || set.fromProposal === 0) return undefined;
  const before = revisions.find((r) => r.revision === set.revision - 1);
  return before && { revision: set.revision, userId: set.userId, before };
}

/** A step a proposal removed: the step as the revision before held it, the step it followed there that the plan still holds (none where it led), and the revision that removed it. */
export type RemovedStep = SetBy & { step: AnalysisStep; after: string | undefined };

/** The steps a proposal removed that the plan has not regained, each marked until a later write to its place: one that holds the step again, or changes it, ends it.
 *  Each is found by the revision `setBy` names for it, so the floor, a member's own write and a revision not read yet answer as they do for a chip. */
export function removedSteps(revisions: readonly AnalysisSpec[], since: number | undefined): RemovedStep[] {
  if (since === undefined || revisions.length === 0) return [];
  const latest = revisions.reduce((a, b) => (b.revision > a.revision ? b : a));
  const keys = new Set(withChanges(revisions).filter((r) => r.revision > since).flatMap((r) => r.changes.filter((c) => c.part === AnalysisSpec_Part.Step).map((c) => c.key)));
  return [...keys].flatMap((key) => {
    if (latest.plan.some((s) => s.step === key)) return [];
    const set = setBy(revisions, since, AnalysisSpec_Part.Step, key);
    const step = set?.before.plan.find((s) => s.step === key);
    if (!set || !step) return [];
    const earlier = set.before.plan.slice(0, set.before.plan.indexOf(step));
    return [{ ...set, step, after: earlier.reverse().find((s) => latest.plan.some((l) => l.step === s.step))?.step }];
  });
}

/** A parameter a proposal removed from a step the plan still holds, as the revision before held it, with the step and plan around it there for its words. */
export type RemovedParam = SetBy & { param: AnalysisStep["params"][number]; step: AnalysisStep };

/** The parameters a proposal removed from the step `key`, each marked until a later write to that parameter: one that sets it again, or changes it, ends it. */
export function removedParams(revisions: readonly AnalysisSpec[], since: number | undefined, key: string): RemovedParam[] {
  if (since === undefined || revisions.length === 0) return [];
  const latest = revisions.reduce((a, b) => (b.revision > a.revision ? b : a));
  const now = latest.plan.find((s) => s.step === key);
  if (!now) return [];
  const names = new Set(revisions.filter((r) => r.revision >= since).flatMap((r) => r.plan.find((s) => s.step === key)?.params.map((p) => p.name) ?? []));
  return [...names].flatMap((name) => {
    if (now.params.some((p) => p.name === name)) return [];
    const set = setBy(revisions, since, AnalysisSpec_Part.Step, key, name);
    const step = set?.before.plan.find((s) => s.step === key);
    const param = step?.params.find((p) => p.name === name);
    return set && step && param ? [{ ...set, param, step }] : [];
  });
}
