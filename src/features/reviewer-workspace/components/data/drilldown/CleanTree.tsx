// Findings of one paper as a library-ui Tree: a node per study level, a line per finding.

import type { ReactNode } from "react";
import { Pill, Users } from "lucide-react";
import { Chip, SearchInput, SegmentedControl, Tree, type TreeNodeState } from "@metacensus/library-ui";
import type { PaperMeta, Row, RunLabels } from "@/features/reviewer-workspace/types";
import { selectionKey, type Selection } from "./selection";
import { prettyValue } from "@/features/reviewer-workspace/model/drilldown/displayLabel";
import { PLACEHOLDER_VALUES, type TreeOrder } from "@/features/reviewer-workspace/model/drilldown/fieldMap";
import {
  LINE_FIELDS,
  identityOf,
  leafLevel,
  levelFieldLabel,
  levelOfNode,
  ownFieldsOf,
  type ShownField,
} from "@/features/reviewer-workspace/model/drilldown/shape";
import {
  displayText,
  fieldLabel,
  humanizeDataWorkspaceField,
  isPopulated,
  type SharedChip,
  type TreeNode,
} from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { Highlight, QUIET_LEGEND, ValueButton } from "./parts";

/** Context shown as tags on an open node, most decisive first; everything else lives in "All extracted fields". */
const CONTEXT_FIELDS = [
  "grade_threshold_id",
  "grading_scale_id",
  "time_window_id",
  "adjustment_status",
  "fp_exposure_id",
  "analysis_population_raw",
  "entity_locus_type",
  "outcome_category",
  "comparison_group_raw",
  "reference_group_raw",
];

/** "Who" levels say what they are: a cohort label alone reads like any other text. */
const LEVEL_KIND: Record<string, { word: string; icon: typeof Users }> = {
  analysis_population_raw: { word: "Cohort", icon: Users },
  fp_exposure_id: { word: "Regimen", icon: Pill },
};

/** Fields a finding's line may add when they differ between its group's findings. */
const EXTRA_FIELDS = [
  "comparison_group_raw",
  "grade_threshold_id",
  "time_window_id",
  "reference_group_raw",
  "grading_scale_id",
  "adjustment_status",
  "fp_exposure_id",
  "analysis_population_raw",
];

/** A node of the Tree: a level of the study tree, or one finding under its findings group. */
export type FindingsItem =
  | { kind: "group"; node: TreeNode }
  | { kind: "finding"; row: Row; group: TreeNode };

export const findingKey = (rowIndex: number) => `row:${rowIndex}`;

const itemKey = (item: FindingsItem) => (item.kind === "group" ? item.node.key : findingKey(item.row.row_index));

const shownValue = (labels: RunLabels, row: Row, field: string) =>
  prettyValue(labels, displayText(row, field), field, row.fields[field]);

const scopeOf = (node: TreeNode) => node.path.map((step) => step.text).join(" › ");

/** Printed group wording that only restates a genetic model ("unit increase in the dosage of the minor allele") — the result says "per allele". */
function restatesModel(labels: RunLabels, field: string, rows: Row[]) {
  return (
    field === "comparison_group_raw" &&
    rows.every((row) => labels.frame_tags[String(row.fields.comparison_group_type ?? "")])
  );
}

function contextChips(labels: RunLabels, chips: SharedChip[], rows: Row[]) {
  const byField = new Map(chips.map((chip) => [chip.field, chip]));
  return CONTEXT_FIELDS.flatMap((field) => {
    const chip = byField.get(field);
    if (!chip || restatesModel(labels, field, rows)) return [];
    if (PLACEHOLDER_VALUES.has(String(rows[0]?.fields[field] ?? ""))) return [];
    return [chip];
  });
}

/** The fields, besides its identity, that tell a group's findings apart. */
function extraFields(labels: RunLabels, group: TreeNode) {
  const identity = group.projection?.identityField;
  const varies = (field: string) =>
    new Set(group.rows.map((row) => (isPopulated(row, field) ? displayText(row, field) : ""))).size > 1;
  return EXTRA_FIELDS.filter(
    (field) => field !== identity && varies(field) && !restatesModel(labels, field, group.rows)
  ).slice(0, 2);
}

/** A node of the tree read through the run's schema, not through a topic's field map. */
const isSchemaNode = (node: TreeNode) => node.findings !== undefined;

/** The field a finding's evidence opens on: its result, else what it is. */
function findingField(labels: RunLabels, row: Row, group: TreeNode) {
  if (isSchemaNode(group)) {
    const level = leafLevel(row);
    return [...identityOf(labels, row, level), ...ownFieldsOf(labels, row, level)][0]?.field ?? level.fields[0] ?? "";
  }
  const identity = group.projection?.identityField ?? null;
  return ["effect_size", identity].find((field) => field && isPopulated(row, field)) ?? identity ?? "effect_size";
}

/* ------------------------------------------------------------ paper line */

/** What every finding of the paper shares; each value opens its evidence. */
export function PaperLine({
  paper,
  rows,
  labels,
  query,
  selectedKey,
  onSelect,
}: {
  paper: PaperMeta;
  rows: Row[];
  labels: RunLabels;
  query: string;
  selectedKey: string;
  onSelect: (selection: Selection) => void;
}) {
  const anchor = rows[0];
  const constant = (field: string) =>
    anchor !== undefined &&
    isPopulated(anchor, field) &&
    rows.every((row) => displayText(row, field) === displayText(anchor, field));
  const facts = ["study_design_id", "fp_exposure_id", "total_n", "analysis_population_raw"].filter(constant);
  if (!anchor || facts.length === 0) return null;
  return (
    <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-foreground">
      {facts.map((field, index) => {
        const selection: Selection =
          rows.length === 1
            ? { kind: "row", paperId: paper.paper_id, rowIndex: anchor.row_index, field }
            : { kind: "shared", paperId: paper.paper_id, field, scopeLabel: "paper", rowIndexes: rows.map((row) => row.row_index) };
        return (
          <span key={field} className="inline-flex items-baseline gap-2">
            {index > 0 && <span className="text-mc-ink-secondary">·</span>}
            {field === "total_n" && <span className="text-muted-foreground">Total N</span>}
            <ValueButton
              row={anchor}
              field={field}
              text={shownValue(labels, anchor, field)}
              query={query}
              title={`${fieldLabel(labels, field)} · ${field}`}
              selected={selectedKey === selectionKey(selection)}
              onSelect={() => onSelect(selection)}
            />
          </span>
        );
      })}
    </p>
  );
}

/* ------------------------------------------------------------------ tree */

type CleanTreeProps = {
  paper: PaperMeta;
  paperName: string;
  tree: TreeNode;
  expanded: readonly string[];
  onExpandedChange: (keys: string[]) => void;
  matched: Set<number>;
  filtering: boolean;
  query: string;
  selected: string | null;
  /** A populated level selects its value, shared by its findings; a finding selects its row. */
  onSelect: (selection: Selection, key: string) => void;
  labels: RunLabels;
};

/** Hook-free, so a test can read the Tree it returns. */
export function CleanTree({
  paper,
  paperName,
  tree,
  expanded,
  onExpandedChange,
  matched,
  filtering,
  query,
  selected,
  onSelect,
  labels,
}: CleanTreeProps) {
  const shownRows = (node: TreeNode) =>
    filtering ? node.rows.filter((row) => matched.has(row.row_index)) : node.rows;
  const itemsUnder = (node: TreeNode): FindingsItem[] =>
    node.projection
      ? shownRows(node).map((row) => ({ kind: "finding", row, group: node }))
      : [
          ...node.children
            .filter((child) => shownRows(child).length > 0)
            .map((child): FindingsItem => ({ kind: "group", node: child })),
          ...(node.findings ?? [])
            .filter((row) => !filtering || matched.has(row.row_index))
            .map((row): FindingsItem => ({ kind: "finding", row, group: node })),
        ];
  const nodes = itemsUnder(tree);

  const byKey = new Map<string, FindingsItem>();
  const index = (items: FindingsItem[]) => {
    for (const item of items) {
      byKey.set(itemKey(item), item);
      if (item.kind === "group") index(itemsUnder(item.node));
    }
  };
  index(nodes);

  const extras = new Map<TreeNode, string[]>();
  const extrasOf = (group: TreeNode) => {
    if (!extras.has(group)) extras.set(group, extraFields(labels, group));
    return extras.get(group)!;
  };

  const groupLabel = (node: TreeNode) => {
    const field = node.field ?? "";
    if (isSchemaNode(node)) {
      const count = shownRows(node).length;
      return `${node.valueText}, ${count} ${count === 1 ? "finding" : "findings"}`;
    }
    const value = node.populated
      ? shownValue(labels, node.rows[0], field)
      : `No ${fieldLabel(labels, field).toLowerCase()} recorded`;
    const count = shownRows(node).length;
    return `${LEVEL_KIND[field] ? `${LEVEL_KIND[field].word}: ` : ""}${value}, ${count} ${count === 1 ? "finding" : "findings"}`;
  };
  const findingLabel = (row: Row, group: TreeNode) => {
    if (isSchemaNode(group)) {
      const level = leafLevel(row);
      return (
        [...identityOf(labels, row, level), ...ownFieldsOf(labels, row, level).slice(0, LINE_FIELDS)]
          .map((entry) => entry.text)
          .join(" · ") || `Finding ${row.row_index + 1}`
      );
    }
    const identity = group.projection?.identityField;
    const what = [identity, ...extrasOf(group)]
      .filter((field): field is string => Boolean(field) && isPopulated(row, field!))
      .map((field) => shownValue(labels, row, field));
    return [...what, resultText(row, labels)].filter(Boolean).join(" · ") || `Finding ${row.row_index + 1}`;
  };

  const select = (key: string) => {
    const item = byKey.get(key);
    if (!item) return;
    if (item.kind === "finding") {
      onSelect(
        { kind: "row", paperId: paper.paper_id, rowIndex: item.row.row_index, field: findingField(labels, item.row, item.group) },
        key
      );
      return;
    }
    const { node } = item;
    const open = expanded.includes(key);
    if (!node.populated || !node.field) {
      onExpandedChange(open ? expanded.filter((entry) => entry !== key) : [...expanded, key]);
      return;
    }
    if (!open) onExpandedChange([...expanded, key]);
    onSelect(
      {
        kind: "shared",
        paperId: paper.paper_id,
        field: node.field,
        scopeLabel: scopeOf(node),
        rowIndexes: node.rows.map((row) => row.row_index),
      },
      key
    );
  };

  return (
    <Tree<FindingsItem>
      label={`Findings in ${paperName}`}
      nodes={nodes}
      nodeKey={itemKey}
      nodeLabel={(item) => (item.kind === "group" ? groupLabel(item.node) : findingLabel(item.row, item.group))}
      nodeChildren={(item) => (item.kind === "group" ? itemsUnder(item.node) : undefined)}
      renderNode={(item, state) =>
        item.kind === "group" ? (
          isSchemaNode(item.node) ? (
            <SchemaGroupLine node={item.node} state={state} count={shownRows(item.node).length} query={query} labels={labels} />
          ) : (
            <GroupLine node={item.node} state={state} count={shownRows(item.node).length} query={query} labels={labels} />
          )
        ) : isSchemaNode(item.group) ? (
          <SchemaFindingLine row={item.row} query={query} labels={labels} />
        ) : (
          <FindingLine row={item.row} identity={item.group.projection?.identityField ?? null} extras={extrasOf(item.group)} query={query} labels={labels} />
        )
      }
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      selected={selected}
      onSelectionChange={select}
      className="mt-5 rounded-lg border bg-white p-2 shadow-sm [&_.mc-tree-label]:flex-1"
    />
  );
}

function GroupLine({
  node,
  state,
  count,
  query,
  labels,
}: {
  node: TreeNode;
  state: TreeNodeState;
  count: number;
  query: string;
  labels: RunLabels;
}) {
  const field = node.field ?? "";
  const kind = LEVEL_KIND[field];
  const chips = node.projection
    ? [...node.projection.shared, ...node.projection.sharedOverflow]
    : [...node.lifted, ...node.liftedOverflow];
  return (
    <span className={`flex w-full items-baseline gap-2 ${state.level === 1 ? "py-1.5" : "py-0.5"}`}>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
        {kind && (
          <Chip className="inline-flex shrink-0 items-center gap-1 self-center text-xs font-bold">
            <kind.icon className="h-3.5 w-3.5" aria-hidden />
            {kind.word}
          </Chip>
        )}
        <span
          title={node.populated ? `${fieldLabel(labels, field)} · ${field}` : undefined}
          className={`min-w-0 break-words ${
            state.level === 1 ? "text-[15px] font-semibold" : state.level === 2 ? "font-medium" : ""
          }`}
        >
          {node.populated ? (
            <Highlight text={shownValue(labels, node.rows[0], field)} query={query} />
          ) : (
            <span className="italic text-muted-foreground">No {fieldLabel(labels, field).toLowerCase()} recorded</span>
          )}
        </span>
        {state.expanded &&
          contextChips(labels, chips, node.rows).map((chip) => (
            <Chip key={chip.field} title={fieldLabel(labels, chip.field)} className="self-center">
              <Highlight text={shownValue(labels, node.rows[0], chip.field)} query={query} />
            </Chip>
          ))}
      </span>
      <Chip family="grey" className="shrink-0 self-center tabular-nums">
        {count}
      </Chip>
    </span>
  );
}

/* ------------------------------------------------------------ findings */

function FindingLine({
  row,
  identity,
  extras,
  query,
  labels,
}: {
  row: Row;
  identity: string | null;
  extras: string[];
  query: string;
  labels: RunLabels;
}) {
  const cell = (field: string, className: string) =>
    isPopulated(row, field) && !restatesModel(labels, field, [row]) ? (
      <span key={field} title={fieldLabel(labels, field)} className={`min-w-0 break-words ${className}`}>
        <Highlight text={shownValue(labels, row, field)} query={query} />
      </span>
    ) : null;
  return (
    <span className="flex w-full flex-wrap items-baseline gap-x-4 gap-y-0.5 py-0.5 text-sm">
      {identity && cell(identity, "font-medium text-foreground")}
      {extras.map((field) => cell(field, "text-muted-foreground"))}
      <Result row={row} query={query} labels={labels} />
    </span>
  );
}

const RATE_FIELDS = ["sensitivity", "specificity", "positive_predictive_value", "negative_predictive_value"];

/** A finding's result in parts: OR per allele 1.7 (1.3–2.4) · p <.001 · 765/1545. */
function resultParts(row: Row, labels: RunLabels): { key: string; label?: string; text: string }[] {
  const text = (field: string) => (isPopulated(row, field) ? displayText(row, field) : "?");
  const parts: { key: string; label?: string; text: string }[] = [];
  if (isPopulated(row, "effect_size")) {
    const measure = labels.measure_labels[String(row.fields.effect_size_type ?? "")] ?? "Effect";
    const frame = labels.frame_tags[String(row.fields.comparison_group_type ?? "")];
    const ci =
      isPopulated(row, "effect_size_ci_lower") || isPopulated(row, "effect_size_ci_upper")
        ? ` (${text("effect_size_ci_lower")}–${text("effect_size_ci_upper")})`
        : "";
    parts.push({ key: "effect_size", label: frame ? `${measure} ${frame}` : measure, text: `${text("effect_size")}${ci}` });
  }
  if (isPopulated(row, "p_value")) parts.push({ key: "p_value", label: "p", text: text("p_value") });
  for (const field of RATE_FIELDS)
    if (isPopulated(row, field)) parts.push({ key: field, label: fieldLabel(labels, field), text: text(field) });
  if (isPopulated(row, "n_events") || isPopulated(row, "n_total"))
    parts.push({ key: "n", text: `${text("n_events")}/${text("n_total")}` });
  else if (isPopulated(row, "count_as_printed_raw"))
    parts.push({ key: "n", text: text("count_as_printed_raw") });
  return parts;
}

const resultText = (row: Row, labels: RunLabels) =>
  resultParts(row, labels)
    .map((part) => (part.label ? `${part.label} ${part.text}` : part.text))
    .join(" · ");

function Result({ row, query, labels }: { row: Row; query: string; labels: RunLabels }) {
  const parts = resultParts(row, labels);
  if (parts.length === 0) return <span className="text-mc-ink-secondary">—</span>;
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
      {parts.map((part) => (
        <span
          key={part.key}
          className={`inline-flex items-baseline gap-1 tabular-nums ${part.key === "effect_size" ? "font-semibold" : ""}`}
        >
          {part.label && <span className="text-xs font-medium text-muted-foreground">{part.label}</span>}
          <Highlight text={part.text} query={query} />
        </span>
      ))}
    </span>
  );
}

/* ----------------------------------------------- read through the schema */

function LabelledValue({ entry, query, labels, className = "" }: { entry: ShownField; query: string; labels: RunLabels; className?: string }) {
  return (
    <span title={entry.field} className={`inline-flex min-w-0 items-baseline gap-1 ${className}`}>
      <span className="text-xs font-medium text-muted-foreground">{levelFieldLabel(labels, entry.field)}</span>
      <span className="min-w-0 break-words tabular-nums">
        <Highlight text={entry.text} query={query} />
      </span>
    </span>
  );
}

function SchemaGroupLine({ node, state, count, query, labels }: { node: TreeNode; state: TreeNodeState; count: number; query: string; labels: RunLabels }) {
  const row = node.rows[0]!;
  const level = levelOfNode(node)!;
  const own = ownFieldsOf(labels, row, level).slice(0, LINE_FIELDS);
  return (
    <span className={`flex w-full items-baseline gap-2 ${state.level === 1 ? "py-1.5" : "py-0.5"}`}>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
        <Chip className="inline-flex shrink-0 items-center self-center text-xs font-bold">
          {humanizeDataWorkspaceField(level.entity)}
        </Chip>
        <span className={`min-w-0 break-words ${state.level === 1 ? "text-[15px] font-semibold" : "font-medium"}`}>
          <Highlight text={node.valueText} query={query} />
        </span>
        {own.map((entry) => (
          <LabelledValue key={entry.field} entry={entry} query={query} labels={labels} className="text-sm text-muted-foreground" />
        ))}
      </span>
      <Chip family="grey" className="shrink-0 self-center tabular-nums">
        {count}
      </Chip>
    </span>
  );
}

function SchemaFindingLine({ row, query, labels }: { row: Row; query: string; labels: RunLabels }) {
  const level = leafLevel(row);
  const identity = identityOf(labels, row, level);
  const own = ownFieldsOf(labels, row, level).slice(0, LINE_FIELDS);
  return (
    <span className="flex w-full flex-wrap items-baseline gap-x-4 gap-y-0.5 py-0.5 text-sm">
      {identity.map((entry) => (
        <span key={entry.field} title={entry.field} className="min-w-0 break-words font-medium text-foreground">
          <Highlight text={entry.text} query={query} />
        </span>
      ))}
      {own.map((entry) => (
        <LabelledValue key={entry.field} entry={entry} query={query} labels={labels} />
      ))}
      {identity.length + own.length === 0 && <span className="text-muted-foreground">Finding {row.row_index + 1}</span>}
    </span>
  );
}

/* -------------------------------------------------------------- controls */

export function CleanControls({
  query,
  onQueryChange,
  filters,
  orders,
  order,
  onOrderChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  /** The paper's filters, and the chips of those that are on. */
  filters: ReactNode;
  /** Whether the paper's findings have the orderings of the topic's field map. */
  orders: boolean;
  order: TreeOrder;
  onOrderChange: (order: TreeOrder) => void;
}) {
  return (
    <div data-controls className="flex flex-wrap items-center gap-2">
      <SearchInput aria-label="Search findings" value={query} onChange={onQueryChange} placeholder="Search" className="w-full md:w-64" />
      {filters}
      {orders && (
        <div className="flex items-center gap-2 md:ml-auto">
          <span aria-hidden="true" className="text-xs font-medium text-muted-foreground">
            Order
          </span>
          <SegmentedControl<TreeOrder>
            label="Order"
            options={[
              { value: "variant_first", label: "Variant, then outcome" },
              { value: "outcome_first", label: "Outcome, then variant" },
            ]}
            value={order}
            onChange={onOrderChange}
            className={QUIET_LEGEND}
          />
        </div>
      )}
    </div>
  );
}
