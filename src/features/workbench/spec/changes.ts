import { AnalysisSpec_Change_Kind as Kind, AnalysisSpec_Part as Part, type AnalysisSpec_Change } from "@metacensus/library-api";
import type { SpecContent } from "./model";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const one = (part: Part, before: unknown, after: unknown): AnalysisSpec_Change[] =>
  same(before, after)
    ? []
    : [{ part, key: "", kind: before === undefined ? Kind.Added : after === undefined ? Kind.Removed : Kind.Changed }];

const keyed = <T,>(part: Part, key: (item: T) => string, before: readonly T[] = [], after: readonly T[] = []): AnalysisSpec_Change[] => {
  const was = new Map(before.map((item) => [key(item), item]));
  const now = new Map(after.map((item) => [key(item), item]));
  return [
    ...[...now].flatMap(([k, item]) =>
      !was.has(k) ? [{ part, key: k, kind: Kind.Added }] : same(was.get(k), item) ? [] : [{ part, key: k, kind: Kind.Changed }],
    ),
    ...[...was.keys()].filter((k) => !now.has(k)).map((k) => ({ part, key: k, kind: Kind.Removed })),
  ];
};

/** What `after` changes from `before`, part by part and keyed as `AnalysisSpec.Change` keys them. */
export const changesOf = (before: SpecContent, after: SpecContent): AnalysisSpec_Change[] => {
  const [b, a] = [before.selection, after.selection];
  const [bc, ac] = [before.comparability, after.comparability];
  return [
    ...one(Part.Question, before.question, after.question),
    ...one(Part.Run, [b?.runId, b?.schemaVersion], [a?.runId, a?.schemaVersion]),
    ...one(Part.Outcome, b?.outcome, a?.outcome),
    ...one(Part.Exposure, b?.exposure, a?.exposure),
    ...one(Part.Comparator, b?.comparator, a?.comparator),
    ...one(Part.Measure, b?.measure, a?.measure),
    ...one(Part.Derived, b?.includeDerived, a?.includeDerived),
    ...one(Part.Counts, b?.counts, a?.counts),
    ...one(Part.Tally, b?.tally, a?.tally),
    ...keyed(Part.Filter, (f) => f.field, b?.filters, a?.filters),
    ...keyed(Part.Variant, (v) => v.name, bc?.variants, ac?.variants),
    ...keyed(Part.Study, (s) => s.paperId, bc?.studies, ac?.studies),
    ...keyed(Part.Overlap, (o) => o.droppedPaperId, bc?.overlaps, ac?.overlaps),
    ...keyed(Part.Exclusion, (e) => e.paperId, bc?.exclusions, ac?.exclusions),
    ...keyed(Part.Step, (s) => s.step, before.plan, after.plan),
    ...one(Part.Sandbox, before.sandbox, after.sandbox),
  ];
};
