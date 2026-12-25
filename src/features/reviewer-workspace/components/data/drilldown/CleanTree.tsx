// Findings of one paper as a library-ui Tree: a node per ancestor row of the run's schema, a line per finding.

import { Fragment, type ReactNode } from "react";
import { Chip, SearchInput, Tree, type TreeNodeState } from "@metacensus/library-ui";
import { runEntityName, type RunTerms } from "@metacensus/library-ui";
import type { PaperMeta, Row } from "@/features/reviewer-workspace/types";
import { selectionKey, type Selection } from "./selection";
import {
  LINE_FIELDS,
  identityOf,
  leafLevel,
  levelOfNode,
  ownFieldsOf,
  scopeOf,
  type ShownField,
} from "@/features/reviewer-workspace/model/drilldown/shape";
import type { TreeNode } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { Highlight } from "./parts";

/** A node of the Tree: a level of the run's schema, or one finding. */
export type FindingsItem = { kind: "group"; node: TreeNode } | { kind: "finding"; row: Row };

export const findingKey = (rowIndex: number) => `row:${rowIndex}`;

const itemKey = (item: FindingsItem) => (item.kind === "group" ? item.node.key : findingKey(item.row.row_index));


/** A line's own fields as it shows them, each label before its value, so a treeitem's name holds its visible text. */
const ownText = (own: ShownField[]) => own.map((entry) => `${entry.name} ${entry.text}`);

/** The field a finding's evidence opens on: its identity, else its first own field. */
function findingField(terms: RunTerms, row: Row) {
  const level = leafLevel(row);
  return [...identityOf(terms, row, level), ...ownFieldsOf(terms, row, level)][0]?.field ?? level.fields[0] ?? "";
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
  terms: RunTerms;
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
  terms,
}: CleanTreeProps) {
  const shownRows = (node: TreeNode) =>
    filtering ? node.rows.filter((row) => matched.has(row.row_index)) : node.rows;
  const itemsUnder = (node: TreeNode): FindingsItem[] => [
    ...node.children
      .filter((child) => shownRows(child).length > 0)
      .map((child): FindingsItem => ({ kind: "group", node: child })),
    ...node.findings
      .filter((row) => !filtering || matched.has(row.row_index))
      .map((row): FindingsItem => ({ kind: "finding", row })),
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

  const groupLabel = (node: TreeNode) => {
    const level = levelOfNode(node)!;
    const own = ownFieldsOf(terms, node.rows[0]!, level).slice(0, LINE_FIELDS);
    const count = shownRows(node).length;
    const shown = [runEntityName(level.entity), node.valueText, ...ownText(own)].filter(Boolean);
    return `${[...shown, count].join(" ")} ${count === 1 ? "finding" : "findings"}`;
  };
  const findingLabel = (row: Row) => {
    const level = leafLevel(row);
    const identity = identityOf(terms, row, level).map((entry) => entry.text);
    return [...identity, ...ownText(ownFieldsOf(terms, row, level).slice(0, LINE_FIELDS))].join(" ") || `Finding ${row.row_index + 1}`;
  };

  const select = (key: string) => {
    const item = byKey.get(key);
    if (!item) return;
    if (item.kind === "finding") {
      onSelect(
        { kind: "row", paperId: paper.paper_id, rowIndex: item.row.row_index, field: findingField(terms, item.row) },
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
      nodeLabel={(item) => (item.kind === "group" ? groupLabel(item.node) : findingLabel(item.row))}
      nodeChildren={(item) => (item.kind === "group" ? itemsUnder(item.node) : undefined)}
      renderNode={(item, state) =>
        item.kind === "group" ? (
          <GroupLine node={item.node} state={state} count={shownRows(item.node).length} query={query} terms={terms} />
        ) : (
          <FindingLine row={item.row} query={query} terms={terms} />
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

/* ----------------------------------------------------------------- lines */

// A line's parts are flex items, so the spaces between them draw nothing; they keep its text, which its treeitem's name holds, a word apart.

function LabelledValue({ entry, query, terms, className = "" }: { entry: ShownField; query: string; terms: RunTerms; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 items-baseline gap-1 ${className}`}>
      <span className="text-xs font-medium text-muted-foreground">{entry.name}</span>{" "}
      <span className="min-w-0 break-words tabular-nums">
        <Highlight text={entry.text} query={query} />
      </span>
    </span>
  );
}

function GroupLine({ node, state, count, query, terms }: { node: TreeNode; state: TreeNodeState; count: number; query: string; terms: RunTerms }) {
  const row = node.rows[0]!;
  const level = levelOfNode(node)!;
  const own = ownFieldsOf(terms, row, level).slice(0, LINE_FIELDS);
  return (
    <span className={`flex w-full items-baseline gap-2 ${state.level === 1 ? "py-1.5" : "py-0.5"}`}>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
        <Chip className="inline-flex shrink-0 items-center self-center text-xs font-bold">
          {runEntityName(level.entity)}
        </Chip>{" "}
        <span className={`min-w-0 break-words ${state.level === 1 ? "text-[15px] font-semibold" : "font-medium"}`}>
          <Highlight text={node.valueText} query={query} />
        </span>
        {own.map((entry) => (
          <Fragment key={entry.field}>
            {" "}
            <LabelledValue entry={entry} query={query} terms={terms} className="text-sm text-muted-foreground" />
          </Fragment>
        ))}
      </span>{" "}
      <Chip family="grey" className="shrink-0 self-center tabular-nums">
        {count}
      </Chip>
    </span>
  );
}

function FindingLine({ row, query, terms }: { row: Row; query: string; terms: RunTerms }) {
  const level = leafLevel(row);
  const identity = identityOf(terms, row, level);
  const own = ownFieldsOf(terms, row, level).slice(0, LINE_FIELDS);
  return (
    <span className="flex w-full flex-wrap items-baseline gap-x-4 gap-y-0.5 py-0.5 text-sm">
      {identity.map((entry) => (
        <Fragment key={entry.field}>
          {" "}
          <span className="min-w-0 break-words font-medium text-foreground">
            <Highlight text={entry.text} query={query} />
          </span>
        </Fragment>
      ))}
      {own.map((entry) => (
        <Fragment key={entry.field}>
          {" "}
          <LabelledValue entry={entry} query={query} terms={terms} />
        </Fragment>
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
}: {
  query: string;
  onQueryChange: (query: string) => void;
  filters?: ReactNode;
}) {
  return (
    <div data-controls className="flex flex-wrap items-center gap-2">
      <SearchInput aria-label="Search findings" value={query} onChange={onQueryChange} placeholder="Search" className="w-full md:w-64" />
      {filters}
    </div>
  );
}
