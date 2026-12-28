// The rules behind a value, in the order the extraction applied them, each a
// step holding the passages it used. Where a passage shows is the caller's.

import type { ReactNode } from "react";
import { runFieldNames } from "@metacensus/library-ui";
import {
  sameSource,
  type Passage,
  type RuleGroup,
  type ValueRule,
} from "@/features/reviewer-workspace/model/valueRules";


interface Props {
  groups: RuleGroup[];
  /** Findings of a shared value that name no rule. */
  withoutRules: number;
  /** Findings the value covers. */
  total: number;
  shared: boolean;
  /** The field's mode is "stated": the paper prints the value, and the rules confirm it. Unset where the run's mode is not known. */
  stated: boolean | undefined;
  /** The value is missing, so no paper prints it whatever the field's mode. */
  missing: boolean;
  /** "value", or "values" for a list field. */
  noun: string;
  /** The passages the page already shows, in the order it numbers them, so a rule's use of one reads as a short line. */
  shown: Passage[];
  /** The present value of a column a rule used, formatted as the page formats values; unset where the row does not hold the column. */
  column: (field: string) => string | undefined;
  /** The entity of the finding's own row, whose fields the rules name. */
  entity: string;
  /** One passage a rule used: `where` is "new" for the first time it shows on the page, else the words of a short line naming where it shows. */
  passage: (passage: Passage, where: Where, rule: ValueRule) => ReactNode;
}

/** Where a rule's passage shows: in full here, or already on the page under `label`. */
export type Where = { kind: "new" } | { kind: "again"; label: string };

const findings = (indexes: number[]) =>
  `${indexes.length === 1 ? "Finding" : "Findings"} ${indexes.map((i) => i + 1).join(", ")}`;

/** What the extraction did with the rules, in words true of the cases the run's frame tells apart: a field the paper prints, one it does not, and a value or mode the app cannot say it of. */
function intro(stated: boolean | undefined, missing: boolean, noun: string, rules: number) {
  const these = noun === "values" ? "these values" : "this value";
  const it = noun === "values" ? "them" : "it";
  const rule = rules === 1 ? "this rule" : "these rules";
  const order = rules === 1 ? "" : ", in this order,";
  if (missing || stated === undefined)
    return `The extraction names ${rule}${order} for ${these}.`;
  return stated
    ? `The paper prints ${these}. The extraction confirmed ${it} with ${rule}${order === "" ? "" : ", in this order"}.`
    : `The extraction applied ${rule}${order} to reach ${these}.`;
}

export function MigrationNote({ version }: { version: string }) {
  return (
    <>
      <p className="text-muted-foreground">Set when the columns changed to {version}.</p>
      <p className="text-muted-foreground">No passage was recorded for it.</p>
    </>
  );
}

/** A rule's title is its exact id, which wraps where it is long; its version is printed as the run gives it. */
function RuleTitle({ rule }: { rule: ValueRule }) {
  return (
    <h4 className="flex flex-wrap items-baseline gap-x-2 leading-8">
      <span className="min-w-0 text-base font-semibold text-foreground [overflow-wrap:anywhere]">
        {rule.rule}
      </span>
      <span className="text-sm text-muted-foreground">
        {rule.version || "No version given"}
      </span>
    </h4>
  );
}

/**
 * Where each rule's passages show, group by group and step by step: in full
 * the first time, then as a short line naming where; a passage a rule names
 * twice is shown once (null). Pure, so a render may run twice.
 */
export function placements(
  groups: readonly { rowIndexes: number[]; rules: ValueRule[] }[],
  shown: readonly Passage[],
  split: boolean
): (Where | null)[][][] {
  const seen: { source: Passage; label: string }[] = shown.map((source, i) => ({
    source,
    label: shown.length > 1 ? `Used source ${i + 1}` : "Used the source above",
  }));
  return groups.map((group) =>
    group.rules.map((rule, step) => {
      const here: Passage[] = [];
      return rule.passages.map((p, i) => {
        if (here.some((q) => sameSource(q, p))) return null;
        here.push(p);
        const earlier = seen.find((q) => sameSource(q.source, p));
        if (earlier) return { kind: "again", label: earlier.label } as const;
        const where = rule.passages.length > 1 ? `Used passage ${i + 1} in step ${step + 1}` : `Used the passage in step ${step + 1}`;
        seen.push({ source: p, label: split ? `${where} of ${findings(group.rowIndexes)}` : where });
        return { kind: "new" } as const;
      });
    })
  );
}

function Steps({
  label,
  rules,
  wheres,
  passage,
  column,
  entity,
}: {
  /** Names the list: "Rules in the order applied", with the findings when they differ. */
  label: string;
  rules: ValueRule[];
  /** `placements` of these rules' passages. */
  wheres: (Where | null)[][];
  passage: Props["passage"];
  column: Props["column"];
  entity: string;
}) {
  return (
    <ol aria-label={label} className="space-y-3">
      {rules.map((rule, index) => (
        <li
          key={`${rule.rule}:${index}`}
          className="flex gap-3 rounded-lg border bg-card p-4"
        >
          <span
            aria-hidden
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mc-fill-solid text-base font-bold text-mc-ink-on-fill"
          >
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <RuleTitle rule={rule} />
            {rule.fields.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Also used:{" "}
                {rule.fields
                  .map((field) => {
                    const value = column(field);
                    const name = runFieldNames(entity, [field])[0];
                    return value === undefined ? name : `${name} ${value}`;
                  })
                  .join(" · ")}
              </p>
            )}
            {rule.passages.length > 0 ? (
              <>
                <p className="mt-3 text-xs font-semibold text-muted-foreground">
                  Passages it used
                </p>
                <ul
                  aria-label={`Passages ${rule.rule} used`}
                  className="mt-1 space-y-2"
                >
                  {rule.passages.map((p, i) => {
                    const where = wheres[index]![i];
                    return where ? <li key={i}>{passage(p, where, rule)}</li> : null;
                  })}
                </ul>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                The extraction names no passage for this rule.
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The rules as numbered steps, each holding its passages. */
export function RulesList({
  groups,
  withoutRules,
  total,
  shared,
  stated,
  missing,
  noun,
  shown,
  passage,
  column,
  entity,
}: Props) {
  const split =
    groups.length > 1 ||
    (shared && groups.length === 1 && groups[0]!.rowIndexes.length < total);
  const wheres = placements(groups, shown, split);
  return (
    <div className="space-y-3">
      {groups.map((group, g) => (
        <div key={group.rowIndexes.join()} className="space-y-2">
          {split && (
            <h4 className="text-sm font-semibold text-foreground">
              {findings(group.rowIndexes)}
            </h4>
          )}
          <p className="text-foreground">
            {intro(stated, missing, noun, group.rules.length)}
          </p>
          <Steps
            label={
              split
                ? `Rules in the order applied, ${findings(group.rowIndexes)}`
                : "Rules in the order applied"
            }
            rules={group.rules}
            wheres={wheres[g]!}
            passage={passage}
            column={column}
            entity={entity}
          />
        </div>
      ))}
      {shared && groups.length === 1 && !split && (
        <p className="text-xs text-muted-foreground">
          Same on all {total} findings.
        </p>
      )}
      {withoutRules > 0 && (
        <p className="text-xs text-mc-tone-caution-ink">
          {withoutRules} of {total} findings name no rule for this value.
        </p>
      )}
    </div>
  );
}
