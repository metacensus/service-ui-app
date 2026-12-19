import { AnalysisSpec_Change_Kind as Kind, AnalysisSpec_Part as Part, type AnalysisSpec_Change } from "@metacensus/library-api";
import type { Held } from "../run/model";
import { changesOf } from "../spec/changes";
import { applyPatch, type SpecContent, type SpecPatch } from "../spec/model";
import type { Proposed } from "../shell/section";

/** What a section marks while no proposal is previewed: the parts the live
 *  proposal touches, each an 8px agent dot, and the parts an Apply just
 *  wrote, each a flash in the member's colour. */
export type Marks = { pending?: Proposed; applied?: Proposed };

/** Where a proposal stands. Only the live one previews and applies. */
export type Status = "live" | "superseded" | "applied" | "dismissed";

/** The one live proposal is the newest that is neither applied nor dismissed;
 *  any older one not acted on is superseded. */
export const statusOf = (index: number, newest: number, acted: Status | undefined): Status =>
  acted ?? (index === newest ? "live" : "superseded");

/** An Apply's Undo stands only while the revision it wrote is the latest; an
 *  Apply on an unsaved spec wrote none, so it offers no Undo. */
export const undoable = (written: number | undefined, latest: number | undefined) =>
  written !== undefined && written === latest;

/** A change's identity within a proposal, for its tick. */
export const idOf = ({ part, key }: AnalysisSpec_Change) => `${part}:${key}`;

const PARTS: Record<Part, string> = {
  [Part.Unspecified]: "part",
  [Part.Question]: "the question",
  [Part.Run]: "the data set",
  [Part.Outcome]: "the outcome",
  [Part.Exposure]: "the exposure",
  [Part.Comparator]: "the comparator",
  [Part.Measure]: "the measure",
  [Part.Derived]: "the values used",
  [Part.Counts]: "the counts",
  [Part.Filter]: "filter",
  [Part.Variant]: "variant",
  [Part.Study]: "study",
  [Part.Overlap]: "overlap",
  [Part.Exclusion]: "exclusion",
  [Part.Step]: "step",
  [Part.Sandbox]: "the sandbox",
};

const VERBS: Record<Kind, string> = {
  [Kind.Unspecified]: "Change",
  [Kind.Added]: "Add",
  [Kind.Removed]: "Remove",
  [Kind.Changed]: "Change",
};

/** One line of a proposal: what it does to one part. */
export const lineText = ({ part, key, kind }: AnalysisSpec_Change) => `${VERBS[kind]} ${PARTS[part]}${key ? ` ${key}` : ""}`;

/** What a proposal changes from `base`, one change per line. */
export const linesOf = (base: SpecContent, patch: SpecPatch) => changesOf(base, applyPatch(base, patch));

/** Whether changes reach the model, which leaves the revision to confirm and run. */
export const changesModel = (lines: readonly AnalysisSpec_Change[]) => lines.some((line) => line.part === Part.Step);

/** Whether one click applies, confirms in the member's name, and runs: steps
 *  alone leave the studies the member confirmed as the inputs, and nothing
 *  `held` keeps the patched revision from Run. */
export const runsOnApply = (lines: readonly AnalysisSpec_Change[], confirmed: boolean, sandbox: boolean, held: readonly Held[]) =>
  confirmed && sandbox && held.length === 0 && lines.length > 0 && lines.every((line) => line.part === Part.Step);

/** A patch that writes `content` back whole: every clause of the selection is
 *  named, so one the content leaves unset is cleared. */
export const whole = (content: Omit<SpecContent, "sandbox">): SpecPatch => ({
  question: content.question,
  selection: content.selection && { outcome: undefined, exposure: undefined, comparator: undefined, ...content.selection },
  comparability: content.comparability,
  plan: content.plan,
});

/** `before`'s list with each ticked key taken from `after`. */
const pickKeyed = <T,>(key: (item: T) => string, taken: (key: string) => boolean, before: readonly T[] = [], after: readonly T[] = []): T[] => {
  if (!before.concat(after).some((item) => taken(key(item)))) return [...before];
  const was = new Map(before.map((item) => [key(item), item]));
  const now = new Map(after.map((item) => [key(item), item]));
  const order = [...now.keys(), ...[...was.keys()].filter((k) => !now.has(k))];
  return order.flatMap((k) => {
    const item = taken(k) ? now.get(k) : was.get(k);
    return item === undefined ? [] : [item];
  });
};

/** The patch that applies only the ticked changes of a proposal over `base`. */
export function picked(base: SpecContent, patch: SpecPatch, ticked: readonly AnalysisSpec_Change[]): SpecPatch {
  const after = applyPatch(base, patch);
  const takes = (part: Part) => (key: string) => ticked.some((change) => change.part === part && change.key === key);
  const one = <T,>(part: Part, before: T, proposed: T) => (takes(part)("") ? proposed : before);
  const [b, a] = [base.selection, after.selection];
  const [bc, ac] = [base.comparability, after.comparability];
  return whole({
    question: one(Part.Question, base.question, after.question),
    selection:
      b && a
        ? {
            runId: one(Part.Run, b.runId, a.runId),
            schemaVersion: one(Part.Run, b.schemaVersion, a.schemaVersion),
            outcome: one(Part.Outcome, b.outcome, a.outcome),
            exposure: one(Part.Exposure, b.exposure, a.exposure),
            comparator: one(Part.Comparator, b.comparator, a.comparator),
            measure: one(Part.Measure, b.measure, a.measure),
            includeDerived: one(Part.Derived, b.includeDerived, a.includeDerived),
            counts: one(Part.Counts, b.counts, a.counts),
            filters: pickKeyed((f) => f.field, takes(Part.Filter), b.filters, a.filters),
          }
        : b,
    comparability:
      bc || ac
        ? {
            variants: pickKeyed((v) => v.name, takes(Part.Variant), bc?.variants, ac?.variants),
            studies: pickKeyed((s) => s.paperId, takes(Part.Study), bc?.studies, ac?.studies),
            overlaps: pickKeyed((o) => o.droppedPaperId, takes(Part.Overlap), bc?.overlaps, ac?.overlaps),
            exclusions: pickKeyed((e) => e.paperId, takes(Part.Exclusion), bc?.exclusions, ac?.exclusions),
          }
        : undefined,
    plan: pickKeyed((s) => s.step, takes(Part.Step), base.plan, after.plan),
  });
}
