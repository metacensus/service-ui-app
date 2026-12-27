// The rules behind a value, as a result's cell names them: each rule, its version
// and the passages it used, in the order the extraction applied them. Nothing here
// says what a rule does; the app holds only the rule's own name.

import type { ResultCell, ResultEvidence, Run } from "@metacensus/library-api";
import { resultFrame } from "@metacensus/library-ui";
import { placeOf } from "@/lib/evidencePlace";
import type { ProvenanceEntry, ProvSource } from "../types";

/** A passage as the result holds it: the evidence's key, so two with the same words and place stay two, its kind, so a table or figure is not searched for as a quote, and its ref and section. `location` is where they read together. */
export type Passage = ProvSource & Partial<Pick<ResultEvidence, "key" | "ref" | "at">> & { kind?: string };

/** The passage a result's evidence is: its text as the quote, its place as the paper numbers it, and no page. */
export const passageFrom = (e: ResultEvidence): Passage => ({
  key: e.key,
  kind: e.kind,
  ref: e.ref,
  at: e.at,
  quote: e.text,
  location: placeOf(e),
});

/** One rule's part in a value: its id as the extraction gave it, its version (empty when none is given) and the passages it used. */
export interface ValueRule {
  rule: string;
  version: string;
  fields: string[];
  passages: Passage[];
}

/** A cell's provenance with the rules behind it. `rules` is empty both where the extraction names none and where the result predates the field. */
export type Provenance = ProvenanceEntry & {
  rules?: ValueRule[];
  migration?: string;
  /** The field's `mode` is "stated": the paper prints the value, so its rules confirm it. Unset where the run's mode is not known. */
  stated?: boolean;
};

/** Whether a value says its columns changed: a migration set it and the cell cites no passage of its own. */
export const showsMigration = (migration: string | undefined, ownSources: number): migration is string =>
  migration !== undefined && ownSources === 0;

/** The cell's rules in order, each with the passages its evidence keys name; a key the result does not hold is left out. */
export function rulesOf(
  cell: Partial<Pick<ResultCell, "derivations">>,
  passageOf: (key: string) => Passage | undefined,
): ValueRule[] {
  return (cell.derivations ?? []).map(({ rule, version, fields, evidenceKeys }) => ({
    rule,
    version,
    fields: fields ?? [],
    passages: [...new Set(evidenceKeys)].flatMap((key) => passageOf(key) ?? []),
  }));
}

/** Whether a field's mode in the run's frame for `schemaVersion` is "stated"; unset when the run holds no such field. */
export function isStated(
  run: Run | undefined,
  schemaVersion: string,
  entity: string,
  field: string,
): boolean | undefined {
  const found = (run && resultFrame(run, { schemaVersion }))
    ?.entities.find((e) => e.name === entity)
    ?.fields.find((f) => f.name === field);
  return found ? found.mode === "stated" : undefined;
}

type Keyed = ProvSource & { key?: string };

/** Whether two passages are one: the same evidence, or, where either has no key, the same place and words. */
export const sameSource = (a: Keyed | null, b: Keyed) =>
  Boolean(a) &&
  (a!.key !== undefined && b.key !== undefined
    ? a!.key === b.key
    : a!.location === b.location && a!.quote === b.quote);

/** A rule step's identity, so findings with the same steps group. */
const signature = (rules: readonly ValueRule[]) =>
  JSON.stringify(
    rules.map((r) => [
      r.rule,
      r.version,
      r.passages.map((p) => p.key ?? [p.location, p.quote]),
    ]),
  );

/** The rules behind one value a review task shows, over every finding it covers. */
export interface ValueRuleSet {
  groups: RuleGroup[];
  /** Findings that name no rule. */
  withoutRules: number[];
  /** As `Provenance.stated`. */
  stated?: boolean;
  /** The value is missing, so no paper prints it. */
  missing?: boolean;
  /** The cell holds several values. */
  several?: boolean;
  /** The present value of each column a rule names, as Review shows values; a column the row does not hold is absent. */
  columns: Record<string, string>;
  /** As `Provenance.migration`. */
  migration?: string;
}

export interface RuleGroup {
  rowIndexes: number[];
  rules: ValueRule[];
}

/** Findings grouped by the rules they name, the largest group first; findings that name none are counted apart. */
export function ruleGroupsOf(
  findings: readonly { row_index: number; rules: ValueRule[] }[],
) {
  const byKey = new Map<string, RuleGroup>();
  const withoutRules: number[] = [];
  for (const { row_index, rules } of findings) {
    if (rules.length === 0) {
      withoutRules.push(row_index);
      continue;
    }
    const key = signature(rules);
    const group = byKey.get(key);
    if (group) group.rowIndexes.push(row_index);
    else byKey.set(key, { rowIndexes: [row_index], rules });
  }
  return {
    groups: [...byKey.values()].sort(
      (a, b) => b.rowIndexes.length - a.rowIndexes.length,
    ),
    withoutRules,
  };
}

/** A value's rules for each finding it covers, from their cells' provenance of `field`. */
export const ruleGroupsFor = (
  rows: readonly { row_index: number; provenance: Record<string, ProvenanceEntry> }[],
  field: string,
) =>
  ruleGroupsOf(
    rows.map((row) => ({
      row_index: row.row_index,
      rules: (row.provenance[field] as Provenance | undefined)?.rules ?? [],
    })),
  );
