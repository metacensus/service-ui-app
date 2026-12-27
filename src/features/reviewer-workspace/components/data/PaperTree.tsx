// One paper's findings, read through the run's schema and shown inline under its row;
// a selected value or finding opens beside it.

"use client";

import type { Result } from "@metacensus/library-api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LoadingState, SplitView, type RunTerms } from "@metacensus/library-ui";
import useNarrow from "@/hooks/useNarrow";
import { rowsOf } from "@/features/reviewer-workspace/data/api";
import { judgmentsQuery, resultQuery, resultsQuery, runsQuery } from "@/features/extraction";
import { useTopicPapers } from "@/features/papers";
import { useApiSchemaSummary } from "@/features/reviewer-workspace/data/api-schema";
import { useReviewIndex } from "@/features/reviewer-workspace/hooks/useReviewIndex";
import { useRunSnapshot } from "@/features/reviewer-workspace/hooks/useRunSnapshot";
import {
  buildDataWorkspaceFieldOptionGroups,
  type DataWorkspaceStatusFilter,
} from "@/features/reviewer-workspace/model/dataWorkspace";
import { matchedRowIndexes, type TreeNode } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { buildFindingsTree, nodeAt } from "@/features/reviewer-workspace/model/drilldown/shape";
import { cellReviewStates } from "@/features/reviewer-workspace/model/rowStatus";
import type {
  PaperMeta,
  ProvSource,
  Row,
} from "@/features/reviewer-workspace/types";
import {
  parseSelectionParam,
  selectionParam,
  type TableState,
} from "@/features/reviewer-workspace/model/returnContext";
import CleanEvidence from "./drilldown/CleanEvidence";
import { CleanControls, CleanTree, findingKey } from "./drilldown/CleanTree";
import { PaperFilters } from "./drilldown/PaperFilters";
import RowDetail from "./drilldown/RowDetail";
import SharedDetail from "./drilldown/SharedDetail";
import { selectionKey, type Selection } from "./drilldown/selection";

export type PaperTreeState = Pick<TableState, "paper" | "q" | "field" | "status" | "sel">;

type PaperTreeProps = {
  topicId: string;
  paper: PaperMeta;
  terms: RunTerms;
  /** Show only findings in the schema selection; acts like a search (opens matching branches). */
  rowFilter?: (row: Row) => boolean;
  /** Seed/mirror for the URL restore: only the focused paper's tree state is carried. */
  initialState?: PaperTreeState;
  onStateChange?: (state: PaperTreeState) => void;
};

export default function PaperTree({ topicId, paper, terms, rowFilter, initialState: seed, onStateChange }: PaperTreeProps) {
  const paperId = paper.paper_id;
  const { runId } = useRunSnapshot(topicId);
  const { name } = useTopicPapers(topicId);
  const schemaFields = useApiSchemaSummary(topicId, runId).summary?.fields;
  // A cell is in the state of the latest judgment on the items covering it; open until both are read.
  const judgments = useQuery({ ...judgmentsQuery(topicId, runId ?? ""), enabled: runId !== null }).data;
  const reviewPaper = useReviewIndex(topicId, runId, terms).index?.papers.find((p) => p.paper_id === paperId);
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
  const rows = useMemo(() => rowsQuery.data ?? [], [rowsQuery.data]);
  const rowsByIndex = useMemo(
    () => new Map(rows.map((row) => [row.row_index, row])),
    [rows]
  );
  // Once the rows are in, a selection of a finding the paper does not hold opens nothing.
  const selectionMissing =
    selection?.kind === "row" && rowsQuery.data !== undefined && !rowsByIndex.has(selection.rowIndex);
  const shownSelection = selectionMissing ? null : selection;
  useEffect(() => {
    if (selectionMissing) select(null);
  }, [selectionMissing]);

  const fieldGroups = useMemo(
    () =>
      buildDataWorkspaceFieldOptionGroups(
        schemaFields ?? [],
        run?.frames.flatMap((frame) => frame.entities.map((entity) => entity.name))
      ),
    [schemaFields, run]
  );

  // Built from every shown row of the paper; filters only hide nodes (see CleanTree).
  const tree = useMemo(() => (rows.length > 0 ? buildFindingsTree(terms, rows) : null), [terms, rows]);

  const matchedIndexes = useMemo(
    () =>
      matchedRowIndexes(terms, rowFilter ? rows.filter(rowFilter) : rows, { query, fieldFilter, statusFilter }, reviewStateOf),
    [fieldFilter, terms, query, reviewStateOf, rowFilter, rows, statusFilter]
  );

  const filtersActive =
    query.trim().length > 0 || fieldFilter !== "all" || statusFilter !== "all" || Boolean(rowFilter);

  // Auto-expansion only reacts to a changed scope (the filters),
  // never to a re-render, so manual expand/collapse is not fought over.
  const rowFilterKey = rowFilter ? "sel" : "";
  const autoKey = `${paperId}|study|${query.trim()}|${fieldFilter}|${statusFilter}|${rowFilterKey}`;
  const lastAutoKey = useRef<string>("");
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

  // A selected level shows what its findings share above its evidence.
  const level =
    shownSelection?.kind === "shared" && selectedNode && tree ? nodeAt(tree, selectedNode) : undefined;
  // A selected finding shows all its fields above its evidence.
  const finding =
    shownSelection?.kind === "row" && selectedNode === findingKey(shownSelection.rowIndex)
      ? rowsByIndex.get(shownSelection.rowIndex)
      : undefined;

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
          terms={terms}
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
      {level && (
        <div className="rounded-lg border bg-white px-4 pb-3 shadow-sm empty:hidden">
          <SharedDetail
            paper={paper}
            node={level}
            query={query}
            selectedKey={selectedKeyText}
            onSelect={(next) => select(next, selectedNode)}
            terms={terms}
          />
        </div>
      )}
      {finding && (
        <div className="rounded-lg border bg-white px-4 pb-3 shadow-sm">
          <RowDetail
            paper={paper}
            paperName={name(paper.paper_id)}
            row={finding}
            query={query}
            selectedKey={selectedKeyText}
            onSelect={(next) => select(next, selectedNode)}
            terms={terms}
            compact
          />
        </div>
      )}
      <CleanEvidence
        key={selectedKeyText}
        paper={paper}
        selection={shownSelection}
        rowsByIndex={rowsByIndex}
        terms={terms}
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
          filters={
            <PaperFilters
              fieldGroups={fieldGroups}
              fieldFilter={fieldFilter}
              statusFilter={statusFilter}
              onFieldFilterChange={setFieldFilter}
              onStatusFilterChange={setStatusFilter}
            />
          }
        />
      </div>
      {(resultsListQuery.isLoading || rowsQuery.isLoading) && <LoadingState label="Loading findings" className="mt-6" />}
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
