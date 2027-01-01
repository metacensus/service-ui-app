import {
  AnalysisFilter_Operator,
  AnalysisMeasure_Kind,
  AnalysisSpec_Part as Part,
  type AnalysisFilter,
  type AnalysisSpec_Part,
} from "@metacensus/library-api";
import { runFieldNames, specChanges, type AnalysisSpecChange, type AnalysisSpecPart } from "@metacensus/library-ui";
import type { Held } from "../run/model";
import { callOf } from "../model-steps/steps";
import { sandboxLabel } from "../entry/model";
import { MEASURES } from "../spec/measure";
import { applyPatch, type SpecContent, type SpecPatch } from "../spec/model";
import type { Authored, Removals } from "../spec/useAuthorship";
import { PART_NAMES, YOUR_DATA_PARTS } from "../spec/parts";
import { countsText } from "../your-data/CountsPicker";
import { VALUES, cap, fieldOf, filterText, labelOf, fieldName, type RunData } from "../your-data/model";
import type { Proposed } from "../shell/section";

/** What a section marks while no proposal is previewed: the parts the live
 *  proposal touches, each an 8px agent dot, and `set`, which says of a part
 *  and its key whether the agent set it: the last revision to change it came
 *  from a proposal that a member used; and `removed`, the steps and the
 *  parameters of a step that such a proposal took out of the plan. */
export type Marks = { pending?: Proposed; set?: (part: AnalysisSpec_Part, key?: string, param?: string) => Authored | undefined; removed?: Removals };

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
export const idOf = ({ part, key }: AnalysisSpecChange) => `${part}:${key}`;

const filterValues = (data: RunData | undefined, field: string, ids: string[]) =>
  ids.map((id) => labelOf(data, data && fieldOf(data, field), id)).join(", ");

/** The words a line draws from the canvas: the run's vocabulary, the topic's paper names and its data sets' names. */
export type Names = { data: RunData | undefined; paper: (paperId: string) => string; run: (runId: string) => string };

/** One line of a proposal as the canvas reads it: the element, what the proposal makes of it, and what it is now. */
export type Parts = { where: string; what: string; now?: string };

/** A proposal's change and the line it is read as. */
export type Line = Parts & { change: AnalysisSpecChange };

const CLAUSES = { [Part.Outcome]: "outcome", [Part.Exposure]: "exposure", [Part.Comparator]: "comparator" } as const;
type Clause = keyof typeof CLAUSES;
const isClause = (part: Part): part is Clause => part in CLAUSES;

/** A tally field as a member names it; the field's own name where the run is not read yet. */
const tallyText = (data: RunData | undefined, name: string) => {
  const field = data && fieldOf(data, name);
  return field ? runFieldNames(field.entity, [field.name])[0] : name;
};

/** A part's text in `content`, as the canvas prints it; undefined where the content holds none. */
const textOf = (part: Part, key: string, content: SpecContent, { data, paper, run }: Names): string | undefined => {
  const { selection, comparability } = content;
  switch (part) {
    case Part.Question:
      return content.question || undefined;
    case Part.Run:
      return selection ? run(selection.runId) : undefined;
    case Part.Outcome:
    case Part.Exposure:
    case Part.Comparator: {
      const filter = selection?.[CLAUSES[part]];
      return filter && filterText(data, filter);
    }
    case Part.Measure:
      return selection && selection.measure !== AnalysisMeasure_Kind.Unspecified ? MEASURES[selection.measure] : undefined;
    case Part.Derived:
      return selection ? VALUES[selection.includeDerived ? "derived" : "reported"] : undefined;
    case Part.Counts:
      return selection?.counts && countsText(selection.counts);
    case Part.Tally:
      return selection?.tally ? tallyText(data, selection.tally) : undefined;
    case Part.Filter: {
      const filter = selection?.filters.find((f) => f.field === key);
      return filter && `${fieldName(data, filter.field)} is ${filterText(data, filter)}`;
    }
    case Part.Variant: {
      const variant = comparability?.variants.find((v) => v.name === key);
      return variant && `${variant.name}: ${variant.raw.join(", ")}`;
    }
    case Part.Study:
      return comparability?.studies.some((s) => s.paperId === key) ? paper(key) : undefined;
    case Part.Overlap:
      return comparability?.overlaps.some((o) => o.droppedPaperId === key) ? paper(key) : undefined;
    case Part.Exclusion:
      return comparability?.exclusions.some((e) => e.paperId === key) ? paper(key) : undefined;
    case Part.Step: {
      const step = content.plan.find((s) => s.step === key);
      return step && callOf(step);
    }
    case Part.Sandbox:
      return content.sandbox === undefined ? undefined : sandboxLabel(content.sandbox);
    default:
      return undefined;
  }
};

/** The parts the spec holds many of, each told from its siblings by its key. */
const KEYED: ReadonlySet<AnalysisSpecPart> = new Set<AnalysisSpecPart>([Part.Filter, Part.Variant, Part.Study, Part.Overlap, Part.Exclusion, Part.Step]);

const filterOf = (content: SpecContent, part: Part, key: string): AnalysisFilter | undefined =>
  part === Part.Filter ? content.selection?.filters.find((f) => f.field === key) : isClause(part) ? content.selection?.[CLAUSES[part]] : undefined;

/** A change to a filter's values alone, read as the values added and removed, and the values it holds today. */
const valuesLine = (before: AnalysisFilter, after: AnalysisFilter, data: RunData | undefined): Pick<Parts, "what" | "now"> | undefined => {
  if (before.field !== after.field || before.operator !== after.operator) return undefined;
  const added = after.values.filter((id) => !before.values.includes(id));
  const removed = before.values.filter((id) => !after.values.includes(id));
  if (added.length + removed.length === 0) return undefined;
  const label = (ids: string[]) => filterValues(data, after.field, ids);
  const out = after.operator === AnalysisFilter_Operator.NotIn;
  const [add, drop] = out ? ["Leave out", "stop leaving out"] : ["Add", "remove"];
  const what = [added.length > 0 && `${add} ${label(added)}`, removed.length > 0 && `${added.length > 0 ? drop : cap(drop)} ${label(removed)}`]
    .filter(Boolean)
    .join(", ");
  if (out) return { what, now: before.values.length > 0 ? `now leaving out ${label(before.values)}` : "now leaving out nothing" };
  const only = removed.length === 0;
  return { what, now: `now ${filterText(data, before)}${only ? " only" : ""}` };
};

/** One line of a proposal: the element as the canvas names it, what the proposal makes of it, and what it is now. */
export function lineOf(change: AnalysisSpecChange, before: SpecContent, after: SpecContent, names: Names): Parts {
  const { key, kind } = change;
  const part = Part[change.part];
  const where = PART_NAMES[part];
  const was = textOf(part, key, before, names);
  const text = textOf(part, key, after, names);
  const named = part === Part.Filter ? fieldName(names.data, key) : key;
  if (kind === "Removed") return { where, what: `Remove ${was ?? named}` };
  if (kind === "Added" && KEYED.has(part)) return { where, what: text ?? named, now: "new" };
  const [b, a] = [filterOf(before, part, key), filterOf(after, part, key)];
  const values = b && a && valuesLine(b, a, names.data);
  if (values) return { where, ...values };
  return { where, what: text ?? key, now: was === undefined ? "now not set" : was === text ? undefined : `now ${was}` };
}

/** One tick of a proposal: a line and the changes it carries. A proposal's steps are one row, "Model". */
export type Row = { id: string; line: Line; changes: AnalysisSpecChange[] };

/** The rows a proposal's lines are ticked as: each line its own, the steps together as one Model line at the first step's place. */
export const rowsOf = (lines: readonly Line[]): Row[] => {
  const steps = lines.filter((line) => line.change.part === Part.Step);
  const model: Row | undefined = steps[0] && {
    id: "model",
    line: { ...steps[0], where: "Model", what: steps.map((step) => step.what).join(", "), now: undefined },
    changes: steps.map((step) => step.change),
  };
  return lines.flatMap((line) =>
    line.change.part !== Part.Step ? [{ id: idOf(line.change), line, changes: [line.change] }] : line === steps[0] && model ? [model] : [],
  );
};

/** A line as the fold names it when it was left out: a keyed part's text already says what it is. */
export const leftOutText = ({ change, where, what }: Line) => (KEYED.has(change.part) ? what : `${where} ${what}`);

/** Whether every line changes what Your data holds. */
const inYourData = (lines: readonly Line[]) => lines.every((line) => YOUR_DATA_PARTS.has(line.change.part));

/** Where ticked lines land when all are Your data's: its filters when each is a filter, else its data. */
export const intoOf = (lines: readonly Line[]): "filters" | "data" | undefined => {
  if (lines.length === 0) return undefined;
  return lines.every((line) => line.change.part === Part.Filter) ? "filters" : inYourData(lines) ? "data" : undefined;
};

/** The button that applies `ticked`: the held path's words when it runs, else the count it uses and where it goes. */
export const buttonText = (ticked: readonly Line[], runs: boolean) => {
  const into = intoOf(ticked);
  return runs ? "Apply and run" : `Use ${ticked.length}${into ? ` in my ${into}` : ""}`;
};

/** What a proposal changes from `base`, one change per line. */
export const linesOf = (base: SpecContent, patch: SpecPatch) => specChanges(base, applyPatch(base, patch));

/** Whether changes reach the model, which leaves the revision to confirm and run. */
export const changesModel = (lines: readonly AnalysisSpecChange[]) => lines.some((line) => line.part === Part.Step);

/** Whether one click applies, confirms in the member's name, and runs: steps
 *  alone leave the studies the member confirmed as the inputs, and nothing
 *  `held` keeps the patched revision from Run. */
export const runsOnApply = (lines: readonly AnalysisSpecChange[], confirmed: boolean, sandbox: boolean, held: readonly Held[]) =>
  confirmed && sandbox && held.length === 0 && lines.length > 0 && lines.every((line) => line.part === Part.Step);

/** A patch that writes `content` back whole: every optional field of the selection is
 *  named, so one the content leaves unset is cleared. */
export const whole = (content: Omit<SpecContent, "sandbox">): SpecPatch => ({
  question: content.question,
  selection: content.selection && { outcome: undefined, exposure: undefined, comparator: undefined, counts: undefined, ...content.selection },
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
export function picked(base: SpecContent, patch: SpecPatch, ticked: readonly AnalysisSpecChange[]): SpecPatch {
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
            tally: one(Part.Tally, b.tally, a.tally),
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
    plan: ticked.some((change) => change.part === Part.Step) ? after.plan : base.plan,
  });
}
