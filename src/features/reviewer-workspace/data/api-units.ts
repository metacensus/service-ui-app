import { Value_Kind, type Result, type ResultCell, type ResultRow, type ReviewItem, type ReviewSet, type Run, type Value } from "@metacensus/library-api";
import type { RunTerms } from "@metacensus/library-ui";
import { cellText, reviewItemText } from "@/features/extraction";
import { cellEvidenceKeys } from "@/lib/cellEvidence";
import { isStated, passageFrom, ruleGroupsOf, rulesOf, showsMigration, type ValueRule, type ValueRuleSet } from "../model/valueRules";
import type {
  ReviewIndex,
  ReviewIndexTask,
  ReviewSource,
  ReviewTaskDetail,
  ReviewTaskQuestion,
  ReviewTasksDocument,
} from "./reviewIndex";

// Review's tasks, from the run's review sets and each paper's result. Every
// item is a task, `selected` or not, carrying its `selected` and `mandatory`
// so Review lists them and leaves the candidates behind a toggle; no task is
// empty. A row is one the
// Data page shows: a row without children, with its ancestors' cells.

/** Unique in the run: a run-wide item is a task in each paper it covers. */
export const reviewTaskId = (paperId: string, itemKey: string) => `${paperId} ${itemKey}`;

type Member = [rowIndex: number, field: string];

type PaperTask = { id: string; item: ReviewItem; members: Member[] };

/** The paper's own set, then the run-wide one; the order the engine shows them. */
function itemsFor(paperId: string, sets: readonly ReviewSet[]): ReviewItem[] {
  return [
    ...sets.filter((s) => s.paperId === paperId),
    ...sets.filter((s) => s.paperId === ""),
  ].flatMap((s) => s.reviewItems);
}

/** Data's rows: one per row without children, which also shows its ancestors' cells. */
function leavesOf(result: Result) {
  const byKey = new Map(result.rows.map((r) => [r.key, r]));
  const parents = new Set(result.rows.map((r) => r.parentKey).filter(Boolean));
  const lineages = result.rows
    .filter((r) => !parents.has(r.key))
    .map((leaf) => {
      const chain: ResultRow[] = [];
      for (let row = byKey.get(leaf.key); row; row = byKey.get(row.parentKey)) chain.push(row);
      return chain;
    });
  const under = new Map<string, number[]>();
  lineages.forEach((chain, i) => {
    for (const row of chain) under.set(row.key, [...(under.get(row.key) ?? []), i]);
  });
  return {
    count: lineages.length,
    under: (rowKey: string) => under.get(rowKey) ?? [],
    cell: (leaf: number, field: string) =>
      lineages[leaf]?.flatMap((row) => row.cells).find((c) => c.field === field),
    entity: (leaf: number, field: string) =>
      lineages[leaf]?.find((row) => row.cells.some((c) => c.field === field))?.entity,
  };
}

function paperTasks(paperId: string, sets: readonly ReviewSet[], result: Result): PaperTask[] {
  const leaves = leavesOf(result);
  const citing = new Map<string, Member[]>();
  for (const row of result.rows)
    for (const cell of row.cells)
      // A rule's passages are shown with a value, and never spread a decision to it.
      for (const key of cell.evidenceKeys)
        citing.set(key, [
          ...(citing.get(key) ?? []),
          ...leaves.under(row.key).map((i): Member => [i, cell.field]),
        ]);
  const seen = new Set<string>();
  return itemsFor(paperId, sets).flatMap((item) => {
    const covered = item.covers.flatMap(({ rowKey, field }) =>
      leaves.under(rowKey).map((i): Member => [i, field])
    );
    const members = ordered(
      covered.length > 0 ? covered : item.evidenceKeys.flatMap((key) => citing.get(key) ?? [])
    );
    const id = reviewTaskId(paperId, item.key);
    if (members.length === 0 || seen.has(id)) return [];
    seen.add(id);
    return [{ id, item, members }];
  });
}

/** Question by question in first-seen field order, rows ascending. */
function ordered(members: Member[]): Member[] {
  const fields = [...new Set(members.map(([, field]) => field))];
  const keyed = new Map(members.map((m) => [`${m[0]} ${m[1]}`, m]));
  return [...keyed.values()].sort(
    (a, b) => fields.indexOf(a[1]) - fields.indexOf(b[1]) || a[0] - b[0]
  );
}

function sourceLine(item: ReviewItem, result: Result): string {
  const at = new Map(result.evidence.map((e) => [e.key, e.at]));
  return [...new Set(item.evidenceKeys.flatMap((key) => at.get(key) || []))].join(" · ");
}

function taskHead(task: PaperTask, result: Result, terms: RunTerms) {
  return {
    id: task.id,
    kind: task.item.kind,
    selected: task.item.selected,
    mandatory: task.item.mandatory,
    title: reviewItemText(task.item, result.rows) || terms.reviewKind(task.item.kind),
    source_line: sourceLine(task.item, result),
  };
}

/** The run's index: every paper a set names and `results` holds. */
export function reviewIndexFromSets(
  runId: string,
  sets: readonly ReviewSet[],
  results: ReadonlyMap<string, Result>,
  terms: RunTerms
): ReviewIndex {
  const paperIds = [...new Set(sets.map((s) => s.paperId).filter((id) => id !== ""))];
  return {
    run_id: runId,
    papers: paperIds.flatMap((paperId) => {
      const result = results.get(paperId);
      if (!result) return [];
      const tasks = paperTasks(paperId, sets, result);
      const fields = [...new Set(tasks.flatMap((t) => t.members.map(([, field]) => field)))];
      return [
        {
          paper_id: paperId,
          fields,
          task_list: tasks.map(
            (task): ReviewIndexTask => ({
              ...taskHead(task, result, terms),
              item_key: task.item.key,
              question_count: new Set(task.members.map(([, field]) => field)).size,
              members: task.members.map(([row, field]) => [row, fields.indexOf(field)]),
            })
          ),
        },
      ];
    }),
  };
}

/** A value's rules over the findings it covers; absent where none names a rule. */
function ruleSetOf(
  found: { row_index: number; rules: ValueRule[] }[],
  { stated, cell, held }: { stated: boolean | undefined; cell: ResultCell | undefined; held: (field: string) => ResultCell | undefined },
  terms: RunTerms
): ValueRuleSet | undefined {
  const { groups, withoutRules } = ruleGroupsOf(found);
  const migration = cell && showsMigration(cell.migration?.version, cell.evidenceKeys.length) ? cell.migration?.version : undefined;
  if (groups.length === 0 && !migration) return undefined;
  const columns: Record<string, string> = {};
  for (const field of new Set(groups.flatMap((g) => g.rules.flatMap((r) => r.fields)))) {
    const column = held(field);
    if (column && !column.values.some((v) => v.kind === Value_Kind.Missing)) columns[field] = cellText(column, terms);
  }
  return {
    groups,
    withoutRules,
    stated,
    missing: cell?.values.some((v) => v.kind === Value_Kind.Missing),
    several: (cell?.values.length ?? 0) > 1,
    columns,
    migration,
  };
}

/** One paper's tasks, with the values and evidence each question shows. */
export function reviewTasksFromSets(
  paperId: string,
  sets: readonly ReviewSet[],
  result: Result,
  run: Run | undefined,
  terms: RunTerms
): ReviewTasksDocument {
  const sourceIndex = new Map(result.evidence.map((e, i) => [e.key, i]));
  const sources: ReviewSource[] = result.evidence.map(passageFrom);
  const sourcesOf = (keys: readonly string[]) =>
    keys.flatMap((key) => sourceIndex.get(key) ?? []);
  const passageOf = (key: string) => {
    const i = sourceIndex.get(key);
    return i === undefined ? undefined : sources[i];
  };
  const leaves = leavesOf(result);

  const detail = (task: PaperTask): ReviewTaskDetail => {
    const byField = new Map<string, number[]>();
    for (const [row, field] of task.members) byField.set(field, [...(byField.get(field) ?? []), row]);
    const questions = [...byField].map(([field, rows]): ReviewTaskQuestion => {
      const byText = new Map<string, { rows: number[]; sources: number[]; cell?: Value; found: { row_index: number; rules: ValueRule[] }[] }>();
      for (const row of rows) {
        const cell = leaves.cell(row, field);
        const text = cell ? cellText(cell, terms) : "";
        const value = byText.get(text) ?? { rows: [], sources: [], cell: cell?.values[0], found: [] };
        value.rows.push(row);
        value.found.push({ row_index: row, rules: cell ? rulesOf(cell, passageOf) : [] });
        value.sources.push(...sourcesOf(cell ? cellEvidenceKeys(cell) : []));
        byText.set(text, value);
      }
      return {
        field,
        entity: leaves.entity(rows[0], field),
        value_text: byText.size === 1 ? [...byText.keys()][0] : `${byText.size} values`,
        values: [...byText].map(([text, v]) => ({
          field,
          value: text,
          sources: [...new Set(v.sources)],
          rows: v.rows,
          cell: v.cell,
          rules: ruleSetOf(v.found, {
            stated: isStated(run, result.schemaVersion, leaves.entity(v.rows[0], field) ?? "", field),
            cell: leaves.cell(v.rows[0], field),
            held: (column) => leaves.cell(v.rows[0]!, column),
          }, terms),
        })),
      };
    });
    const cited = [
      ...new Set([
        ...sourcesOf(task.item.evidenceKeys),
        ...questions.flatMap((q) => q.values.flatMap((v) => v.sources)),
      ]),
    ];
    return {
      ...taskHead(task, result, terms),
      headers: [],
      questions,
      citations: cited.map((source) => ({
        location: sources[source].location,
        label: result.evidence[source].ref || result.evidence[source].kind,
        quote: sources[source].quote,
        pages: [],
        resolutions: {},
        source,
      })),
    };
  };

  return {
    paper_id: paperId,
    study_wide: { context: [], full: [] },
    headers: [],
    rows: Object.fromEntries(
      Array.from({ length: leaves.count }, (_, i) => [String(i), { document_id: paperId }])
    ),
    evidence: { sources },
    tasks: paperTasks(paperId, sets, result).map(detail),
  };
}
