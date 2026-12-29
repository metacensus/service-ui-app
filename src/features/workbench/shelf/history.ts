import {
  AnalysisSpec_Change_Kind as Kind,
  AnalysisSpec_Part as Part,
  Analysis_Status,
  type Analysis,
  type AnalysisSpec,
  type AnalysisSpec_Change,
} from "@metacensus/library-api";
import { findingsOf, modelOf, resolve, valueLine, valuesOf } from "../result/model";
import { isRunning } from "../run/queries";
import { changesOf } from "../spec/changes";
import { contentOf } from "../spec/model";

/** What `after` changes from `before`: the server's `changes` where `after` is the next revision, else as `changesOf` reckons it; undefined until both are read. */
export function between(before: AnalysisSpec | undefined, after: AnalysisSpec | undefined): readonly AnalysisSpec_Change[] | undefined {
  if (!before || !after) return undefined;
  if (before.revision === after.revision) return [];
  return after.revision === before.revision + 1 ? after.changes : changesOf(contentOf(before), contentOf(after));
}

const PARTS: Record<Part, string> = {
  [Part.Unspecified]: "a part",
  [Part.Question]: "the question",
  [Part.Run]: "the data set",
  [Part.Outcome]: "the outcome",
  [Part.Exposure]: "the exposure",
  [Part.Comparator]: "the comparator",
  [Part.Measure]: "the measure",
  [Part.Derived]: "derived values",
  [Part.Counts]: "the counts",
  [Part.Tally]: "the tally",
  [Part.Filter]: "the filter on",
  [Part.Variant]: "the variant",
  [Part.Study]: "the row standing for",
  [Part.Overlap]: "the overlap dropping",
  [Part.Exclusion]: "the exclusion of",
  [Part.Step]: "step",
  [Part.Sandbox]: "the sandbox",
};

const KINDS: Record<Kind, string> = {
  [Kind.Unspecified]: "touched",
  [Kind.Added]: "added",
  [Kind.Removed]: "removed",
  [Kind.Changed]: "changed",
};

const PAPERS = new Set([Part.Study, Part.Overlap, Part.Exclusion]);

/** The changes as one sentence, a paper's key by its title: "Changed step s1; added the exclusion of Trial B." */
export function changeWords(changes: readonly AnalysisSpec_Change[], name: (paperId: string) => string): string {
  if (changes.length === 0) return "Nothing differs.";
  const each = changes.map(({ part, key, kind }) =>
    [KINDS[kind], PARTS[part], key && (PAPERS.has(part) ? name(key) : key)].filter(Boolean).join(" "),
  );
  const text = each.join("; ");
  return `${text[0]!.toUpperCase()}${text.slice(1)}.`;
}

/** An analysis's place on the shelf, from 1, and what its revision's plan names. */
export type Numbered = { analysis: Analysis; number: number; revision: AnalysisSpec | undefined };

/** The pooling step's model, from the revision the analysis ran from. */
export const modelIn = ({ analysis, revision }: Pick<Numbered, "analysis" | "revision">) =>
  modelOf(revision?.plan, findingsOf(analysis.findings).pooled?.step ?? revision?.plan.find((s) => s.call === "pool")?.step);

/** Whether an analysis can be compared: it has ended and not failed. */
export const comparable = (analysis: Analysis) => !isRunning(analysis) && analysis.status !== Analysis_Status.Failed;

export type HistoryRow = {
  id: string;
  number: string;
  changed: string;
  headline: string;
  k: string;
  iSquared: string;
  by: string;
  /** The raw name `by` is sorted and searched on. */
  byName: string;
  when: string;
};

/** One row per result for All results: what changed from the result before it, its headline, k, I², who ran it and when. */
export function historyRows(
  numbered: readonly Numbered[],
  name: (paperId: string) => string,
  member: (userId: string) => { label: string; name: string },
  when: (recorded: string) => string,
): HistoryRow[] {
  return numbered.map(({ analysis, number, revision }, i) => {
    const before = numbered[i - 1];
    const changes = before ? between(before.revision, revision) : [];
    const { pooled, heterogeneity, estimates } = findingsOf(analysis.findings, revision?.plan);
    // With several estimates k and I² are each estimate's own, so no one stands for the result.
    const one = estimates.length < 2;
    const values = valuesOf(analysis);
    const who = member(analysis.userId);
    return {
      id: analysis.id,
      number: String(number),
      changed: !before ? "First result" : changes ? changeWords(changes, name) : "…",
      headline: valueLine(analysis),
      k: pooled && one ? String(pooled.rows.length) : "—",
      iSquared: heterogeneity && one ? `${resolve(values, heterogeneity.iSquared)}%` : "—",
      by: who.label,
      byName: who.name,
      when: analysis.recorded ? when(analysis.recorded) : "",
    };
  });
}
