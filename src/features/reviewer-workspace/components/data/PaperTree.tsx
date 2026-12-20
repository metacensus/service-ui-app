// One paper's study tree (By variant / By outcome), shown inline under its row;
// a selected value or finding opens beside it.

"use client";

import type { Result } from "@metacensus/library-api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Combobox, Field, Label, LoadingState, Select, SplitView } from "@metacensus/library-ui";
import { rowsOf } from "@/features/reviewer-workspace/data/api";
import { judgmentsQuery, resultQuery, resultsQuery, runsQuery } from "@/features/extraction";
import { useTopicPapers } from "@/features/papers";
import { useApiSchemaSummary } from "@/features/reviewer-workspace/data/api-schema";
import { useReviewIndex } from "@/features/reviewer-workspace/hooks/useReviewIndex";
import { useRunSnapshot } from "@/features/reviewer-workspace/hooks/useRunSnapshot";
import {
  DATA_WORKSPACE_STATUS_FILTERS,
  buildDataWorkspaceFieldOptionGroups,
  type DataWorkspaceFieldOption,
  type DataWorkspaceFieldOptionGroup,
  type DataWorkspaceStatusFilter,
} from "@/features/reviewer-workspace/model/dataWorkspace";
import type { TreeOrder } from "@/features/reviewer-workspace/model/drilldown/fieldMap";
import {
  matchedRowIndexes,
  treeLeaves,
  type TreeNode,
} from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { buildFindingsTree, readerOf } from "@/features/reviewer-workspace/model/drilldown/shape";
import { orderByHighlight } from "@/features/reviewer-workspace/model/drilldown/highlightOrder";
import {
  hiddenResultFields,
  hideUnhighlightedValues,
} from "@/features/reviewer-workspace/model/drilldown/textHighlight";
import { hasTextHighlight } from "@/features/reviewer-workspace/model/highlight";
import { cellReviewStates } from "@/features/reviewer-workspace/model/rowStatus";
import type {
  PaperMeta,
  ProvSource,
  Row,
  RunLabels,
} from "@/features/reviewer-workspace/types";
import {
  parseSelectionParam,
  selectionParam,
  type TableState,
} from "@/features/reviewer-workspace/model/returnContext";
import CleanEvidence from "./drilldown/CleanEvidence";
import { CleanControls, CleanTree, PaperLine, findingKey } from "./drilldown/CleanTree";
import RowDetail from "./drilldown/RowDetail";
import { selectionKey, type Selection } from "./drilldown/selection";
import useNarrow from "./drilldown/useNarrow";

export type PaperTreeState = Pick<TableState, "paper" | "q" | "field" | "status" | "sel">;

type PaperTreeProps = {
  topicId: string;
  paper: PaperMeta;
  labels: RunLabels;
  /** Show only findings in the schema selection; acts like a search (opens matching branches). */
  rowFilter?: (row: Row) => boolean;
  /** Seed/mirror for the URL restore: only the focused paper's tree state is carried. */
  initialState?: PaperTreeState;
  onStateChange?: (state: PaperTreeState) => void;
};

const hasHighlight = (row: Row) =>
  Object.values(row.provenance).some((entry) => entry.sources.some(hasTextHighlight));

export default function PaperTree({ topicId, paper, labels, rowFilter, initialState: seed, onStateChange }: PaperTreeProps) {
  const paperId = paper.paper_id;
  const { runId } = useRunSnapshot(topicId);
  const { name } = useTopicPapers(topicId);
  const schemaFields = useApiSchemaSummary(topicId, runId).summary?.fields;
  // A cell is in the state of the latest judgment on the items covering it; open until both are read.
  const judgments = useQuery({ ...judgmentsQuery(topicId, runId ?? ""), enabled: runId !== null }).data;
  const reviewPaper = useReviewIndex(topicId, runId).index?.papers.find((p) => p.paper_id === paperId);
  const reviewStateOf = useMemo(
    () => cellReviewStates(reviewPaper, judgments ?? []),
    [reviewPaper, judgments]
  );

  const focusedSeed = seed?.paper === paperId ? seed : undefined;
  const seededStatus = focusedSeed?.status ?? "all";
  const [query, setQuery] = useState(focusedSeed?.q ?? "");
  const [fieldFilter, setFieldFilter] = useState(focusedSeed?.field ?? "all");
  const [statusFilter, setStatusFilter] =
    useState<DataWorkspaceStatusFilter>(seededStatus);
  const [treeOrder, setTreeOrder] = useState<TreeOrder>("variant_first");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [selection, setSelection] = useState<Selection | null>(() => {
    if (!focusedSeed) return null;
    const parsed = parseSelectionParam(focusedSeed.paper, focusedSeed.sel);
    return parsed
      ? { kind: "row", paperId: parsed.paperId, rowIndex: parsed.rowIndex, field: parsed.field }
      : null;
  });
  // The Tree's node or finding behind the selection; none for a value picked elsewhere.
  const [selectedNode, setSelectedNode] = useState<string | null>(() =>
    selection?.kind === "row" ? findingKey(selection.rowIndex) : null
  );
  const select = useCallback((next: Selection | null, node: string | null = null) => {
    setSelection(next);
    setSelectedNode(node);
  }, []);
  const [activeSource, setActiveSource] = useState<ProvSource | null>(null);

  const resultsListQuery = useQuery({ ...resultsQuery(topicId, runId ?? ""), enabled: Boolean(runId) });
  const summary = resultsListQuery.data?.find((result) => result.paperId === paperId);
  const resultId = summary?.id;
  // The run's frames say which fields the paper prints, so which of a value's rules confirm it.
  const run = useQuery({ ...runsQuery(topicId), select: (runs) => runs.find((r) => r.id === runId) }).data;
  const rowsQuery = useQuery({
    ...resultQuery(topicId, runId ?? "", resultId ?? ""),
    enabled: Boolean(resultId) && run !== undefined,
    select: useCallback((result: Result) => (run ? rowsOf(result, run) : []), [run]),
  });
  const reader = run && summary ? readerOf(run, summary.schemaVersion) : "schema";
  // Where the paper's sources carry highlights, only the findings and result values with one; the fetched rows stay untouched.
  const highlighted = useMemo(() => (rowsQuery.data ?? []).some(hasHighlight), [rowsQuery.data]);
  const rows = useMemo(
    () => (highlighted ? hideUnhighlightedValues(rowsQuery.data ?? []) : (rowsQuery.data ?? [])),
    [highlighted, rowsQuery.data]
  );
  const rowsByIndex = useMemo(
    () => new Map(rows.map((row) => [row.row_index, row])),
    [rows]
  );
  const fetchedByIndex = useMemo(
    () => new Map((rowsQuery.data ?? []).map((row) => [row.row_index, row])),
    [rowsQuery.data]
  );
  const hiddenFieldsOf = (rowIndex: number) => {
    const fetched = fetchedByIndex.get(rowIndex);
    return fetched && highlighted ? hiddenResultFields(fetched) : [];
  };
  // Once the rows are in, a selection of a finding or value the rule hides opens nothing.
  const selectionHidden =
    selection?.kind === "row" &&
    rowsQuery.data !== undefined &&
    (!rowsByIndex.has(selection.rowIndex) || hiddenFieldsOf(selection.rowIndex).includes(selection.field));
  const shownSelection = selectionHidden ? null : selection;
  useEffect(() => {
    if (selectionHidden) select(null);
  }, [selectionHidden]);

  const fieldGroups = useMemo(
    () =>
      buildDataWorkspaceFieldOptionGroups(schemaFields ?? []),
    [schemaFields]
  );

  // Built from every shown row of the paper; filters only hide nodes (see CleanTree).
  const tree = useMemo(
    () =>
      rows.length > 0
        ? orderByHighlight(buildFindingsTree(labels, rows, treeOrder, reader))
        : null,
    [labels, rows, treeOrder, reader]
  );

  const matchedIndexes = useMemo(
    () =>
      matchedRowIndexes(labels, rowFilter ? rows.filter(rowFilter) : rows, { query, fieldFilter, statusFilter }, reviewStateOf),
    [fieldFilter, labels, query, reviewStateOf, rowFilter, rows, statusFilter]
  );

  const filtersActive =
    query.trim().length > 0 || fieldFilter !== "all" || statusFilter !== "all" || Boolean(rowFilter);

  // Auto-expansion only reacts to a changed scope (order / filters),
  // never to a re-render, so manual expand/collapse is not fought over.
  // Switching By variant / By outcome is not a new scope unless a search is
  // active: the open levels carry over instead.
  const rowFilterKey = rowFilter ? "sel" : "";
  const autoKey = `${paperId}|study|${query.trim()}|${fieldFilter}|${statusFilter}|${rowFilterKey}|${filtersActive ? treeOrder : ""}`;
  const lastAutoKey = useRef<string>("");

  // Carry open levels across an order switch. Node keys are paths from the root
  // ("tree:<order>|field=value|…"); a level with the same path in the other order
  // (the cohort / regimen levels, which come first in both) stays open.
  const lastOrder = useRef<TreeOrder>(treeOrder);
  useEffect(() => {
    if (lastOrder.current === treeOrder) return;
    const from = `tree:${lastOrder.current}`;
    const to = `tree:${treeOrder}`;
    lastOrder.current = treeOrder;
    select(null);
    setActiveSource(null);
    if (filtersActive) return;
    setExpanded((current) => current.map((key) => (key.startsWith(from) ? to + key.slice(from.length) : key)));
  }, [treeOrder, filtersActive]);
  useEffect(() => {
    if (lastAutoKey.current === autoKey) return;
    if (!tree) return;
    lastAutoKey.current = autoKey;
    const open = new Set<string>();
    const hasMatch = (node: TreeNode) => node.rows.some((row) => matchedIndexes.has(row.row_index));
    if (!query.trim()) {
      for (const child of tree.children) if (!filtersActive || hasMatch(child)) open.add(child.key);
    } else if (filtersActive && matchedIndexes.size <= 150) {
      // Open every branch that holds a match, down to its findings table.
      const walk = (node: TreeNode) => {
        for (const child of node.children) {
          if (!hasMatch(child)) continue;
          open.add(child.key);
          walk(child);
        }
      };
      walk(tree);
    } else if (filtersActive) {
      // Too many matches to open them all: open the path to the first matching findings table.
      let node: TreeNode | undefined = tree;
      while (node && node.children.length > 0) {
        node = node.children.find(hasMatch);
        if (node) open.add(node.key);
      }
    }
    setExpanded([...open]);
  }, [autoKey, filtersActive, matchedIndexes, tree, query]);

  useEffect(() => {
    setActiveSource(null);
  }, [selectionKey(selection)]);

  const snapshotOf = () => ({
    paper: paperId,
    q: query,
    field: fieldFilter,
    status: statusFilter,
    sel:
      selection?.kind === "row" && selection.paperId === paperId
        ? selectionParam(selection)
        : "",
  });
  const lastEmitted = useRef<string>(JSON.stringify(snapshotOf()));
  useEffect(() => {
    if (!onStateChange) return;
    const snapshot = snapshotOf();
    const key = JSON.stringify(snapshot);
    if (lastEmitted.current === key) return;
    lastEmitted.current = key;
    onStateChange(snapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps — mirror on user edits only; lastEmitted is a ref.
  }, [query, fieldFilter, statusFilter, selection, paperId, onStateChange]);

  const selectedKeyText = selectionKey(shownSelection);

  // A selected finding shows all its fields above its evidence.
  const finding =
    shownSelection?.kind === "row" && selectedNode === findingKey(shownSelection.rowIndex)
      ? rowsByIndex.get(shownSelection.rowIndex)
      : undefined;
  const findingGroup =
    finding && tree ? treeLeaves(tree).find((leaf) => leaf.rows.some((row) => row.row_index === finding.row_index)) : undefined;

  // Below 1400px the evidence card covers the tree, which stays mounted.
  const takeover = useNarrow("(max-width: 1399px)");
  const overlay = takeover && Boolean(shownSelection);
  const sideBySide = Boolean(shownSelection) && !takeover;
  useEffect(() => {
    if (!selection) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection]);
  useEffect(() => {
    if (!overlay) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [overlay]);
  // Opening or closing the split remounts the findings: focus returns to the
  // treeitem or value last focused among them, by its place.
  const root = useRef<HTMLDivElement>(null);
  const lastFocused = useRef(-1);
  const focusables = () => [
    ...(root.current?.querySelector("[data-findings]")?.querySelectorAll<HTMLElement>('[role="treeitem"], button') ?? []),
  ];
  useEffect(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    focusables()[lastFocused.current]?.focus();
  }, [sideBySide]);

  const queryActive = query.trim().length > 0;
  const filterOnly = fieldFilter !== "all" || statusFilter !== "all";

  const findings = (
    <div data-findings className="min-w-0">
      <PaperLine
        paper={paper}
        rows={rows}
        labels={labels}
        query={query}
        selectedKey={selectedKeyText}
        onSelect={(next) => select(next)}
      />
      {((resultsListQuery.isError && !resultsListQuery.data) || (rowsQuery.isError && !rowsQuery.data)) && (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Could not load rows for the selected paper.
        </div>
      )}
      {tree && (
        <CleanTree
          paper={paper}
          paperName={name(paper.paper_id)}
          tree={tree}
          expanded={expanded}
          onExpandedChange={setExpanded}
          matched={matchedIndexes}
          filtering={filtersActive}
          query={query}
          selected={selectedNode}
          onSelect={select}
          labels={labels}
        />
      )}
      {filtersActive && rowsQuery.isSuccess && matchedIndexes.size === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">
          {queryActive && filterOnly
            ? `No findings match “${query.trim()}” under the current filters.`
            : queryActive
              ? `No findings match “${query.trim()}”.`
              : filterOnly
                ? `No findings match the current filters.`
                : `No findings in this paper match the selection.`}
        </p>
      )}
    </div>
  );

  const aside = shownSelection && runId && (
    <div className="flex min-w-0 flex-col gap-4">
      {finding && (
        <div className="rounded-lg border bg-white px-4 pb-3 shadow-sm">
          <RowDetail
            paper={paper}
            row={finding}
            query={query}
            selectedKey={selectedKeyText}
            onSelect={(next) => select(next, selectedNode)}
            groupVaryingCount={findingGroup?.projection?.varyingCount ?? 0}
            labels={labels}
            reader={reader}
            compact
            hiddenFields={hiddenFieldsOf(finding.row_index)}
          />
        </div>
      )}
      <CleanEvidence
        key={selectedKeyText}
        paper={paper}
        selection={shownSelection}
        rowsByIndex={rowsByIndex}
        labels={labels}
        reader={reader}
        activeSource={activeSource}
        onSourceSelect={setActiveSource}
        onClose={() => select(null)}
      />
    </div>
  );

  return (
    <div
      ref={root}
      className="px-3 pb-4 md:px-4"
      onFocus={(event) => {
        const at = focusables().indexOf(event.target as HTMLElement);
        if (at >= 0) lastFocused.current = at;
      }}
    >
      <div className="pt-3">
        <CleanControls
          query={query}
          onQueryChange={setQuery}
          orders={reader === "fieldMap"}
          order={treeOrder}
          onOrderChange={setTreeOrder}
        />
      </div>
      {(resultsListQuery.isLoading || rowsQuery.isLoading) && <LoadingState label="Loading findings" className="mt-6" />}
      <PaperTreeMoreFilters
        fieldGroups={fieldGroups}
        fieldFilter={fieldFilter}
        statusFilter={statusFilter}
        onFieldFilterChange={setFieldFilter}
        onStatusFilterChange={setStatusFilter}
      />
      {sideBySide && aside ? (
        <div className="mt-3 h-[calc(100vh-4rem)]">
          <SplitView
            start={findings}
            end={aside}
            startLabel="Findings"
            endLabel="Evidence"
            storageKey="reviewer-data-findings-split"
            defaultShare={0.45}
          />
        </div>
      ) : (
        <>
          {findings}
          {aside && (
            <aside aria-label="Evidence" className="fixed inset-0 z-40 overflow-y-auto bg-background px-4 pb-10 pt-2 md:px-6">
              {aside}
            </aside>
          )}
        </>
      )}
    </div>
  );
}

function PaperTreeMoreFilters({
  fieldGroups,
  fieldFilter,
  statusFilter,
  onFieldFilterChange,
  onStatusFilterChange,
}: {
  fieldGroups: DataWorkspaceFieldOptionGroup[];
  fieldFilter: string;
  statusFilter: DataWorkspaceStatusFilter;
  onFieldFilterChange: (field: string) => void;
  onStatusFilterChange: (status: DataWorkspaceStatusFilter) => void;
}) {
  return (
    <details className="mt-3 border-t pt-3">
      <summary className="cursor-pointer text-sm font-bold text-foreground">
        More filters
        {(fieldFilter !== "all" || statusFilter !== "all") && (
          <span className="ml-2 text-xs font-normal text-mc-ink-accent">
            Filters applied
          </span>
        )}
      </summary>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <Field>
          <Label>Field</Label>
          <Combobox<DataWorkspaceFieldOption>
            sections={fieldGroups.map((group) => ({ title: group.label, items: group.options }))}
            itemKey={(option) => option.value}
            itemLabel={(option) => option.label}
            value={fieldFilter === "all" ? null : fieldFilter}
            onChange={(value) => onFieldFilterChange(value ?? "all")}
            placeholder="All populated fields"
            openOn="focus"
          />
        </Field>
        <Field>
          <Label>Review status</Label>
          <Select
            value={statusFilter}
            onChange={(event) => onStatusFilterChange(event.target.value as DataWorkspaceStatusFilter)}
          >
            {DATA_WORKSPACE_STATUS_FILTERS.map((status) => (
              <option key={status} value={status}>
                {status === "all" ? "All statuses" : `${status.charAt(0).toUpperCase()}${status.slice(1)}`}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </details>
  );
}
