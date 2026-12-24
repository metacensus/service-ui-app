// Data → Table page: schema-first selection with study trees inline; page state round-trips through the URL.

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState, LoadingState } from "@metacensus/library-ui";
import { NO_LABELS, fetchSchemaIndex, withCategoryCounts } from "@/features/reviewer-workspace/data/api";
import { useRunResults, useSchemaGroups } from "@/features/reviewer-workspace/data/api-schema";
import {
  reviewerWorkspaceQueryKeys,
  useRunSnapshot,
} from "@/features/reviewer-workspace/hooks/useRunSnapshot";
import { useApprovedRun } from "@/features/reviewer-workspace/hooks/useApprovedRun";
import { useMemberName } from "@/features/reviewer-workspace/hooks/useMemberName";
import type { PaperMeta } from "@/features/reviewer-workspace/types";
import {
  type TableState,
} from "@/features/reviewer-workspace/model/returnContext";
import {
  catalogOf,
  rowMatcher,
  selectionOfTermKeys,
  termsOf,
  TERM_COLORS,
  type Term,
  type TermColor,
} from "@/features/reviewer-workspace/model/schemaSelect";
import { useTopicPapers } from "@/features/papers";
import { useWithheld } from "@/features/analysis/hooks/useWithheld";
import { withheldReason } from "@/features/analysis/model/evidenceQuestion";
import PaperTree, { type PaperTreeState } from "./PaperTree";
import SchemaSelect, {
  INITIAL_SELECT_STATE,
  type SelectState,
} from "./SchemaSelect";

type DataWorkspaceProps = {
  topicId: string;
  initialTable?: TableState;
  onTableStateChange?: (state: TableState) => void;
};

export default function DataWorkspace({ topicId, initialTable: seed, onTableStateChange }: DataWorkspaceProps) {
  const {
    runId,
    manifestQuery,
    runLabelsQuery,
  } = useRunSnapshot(topicId);
  const runLabels = runLabelsQuery.data ?? NO_LABELS;
  const queryClient = useQueryClient();
  const groupsRead = useSchemaGroups(topicId, runId);
  // Groups without their labels would list no category, so a failed vocabulary read is an error here.
  const schema = { ...groupsRead, isError: groupsRead.isError || groupsRead.vocabulariesFailed };
  const catalog = useMemo(() => catalogOf(schema.groups ?? []), [schema.groups]);

  const indexQuery = useQuery({
    queryKey: reviewerWorkspaceQueryKeys.schemaIndex(runId ?? "unresolved"),
    queryFn: () => fetchSchemaIndex(queryClient, topicId, runId!),
    enabled: Boolean(runId),
  });
  const approved = useApprovedRun(topicId, runId);
  const nameOf = useMemberName(topicId);

  // The table lists the papers at once; each paper's category counts follow as its result is read.
  const read = useRunResults(topicId, runId, schema.groups !== undefined && !schema.isError);
  const gate = useWithheld(topicId);
  const withheld = gate.withheld;
  // A withheld paper's result is never counted: it is marked counted with nothing in it, so it shows no counts and is not still being read.
  const index = useMemo(() => {
    if (!indexQuery.data || !groupsRead.run || !withheld) return undefined;
    const open = (i: number) => withheld.has(indexQuery.data.papers[i].paper_id);
    const counted = withCategoryCounts(indexQuery.data, catalog, read.results.map((result, i) => (open(i) ? undefined : result)), groupsRead.run);
    return { ...counted, papers: counted.papers.map((paper, i) => (open(i) ? { ...paper, row_count: 0, categories: {} } : paper)) };
  }, [indexQuery.data, catalog, read.results, groupsRead.run, withheld]);
  const withheldIds = useMemo(() => new Set(withheld?.keys()), [withheld]);

  const [state, setState] = useState<SelectState>(() => {
    if (!seed) return INITIAL_SELECT_STATE;
    return {
      ...INITIAL_SELECT_STATE,
      scope: seed.scope ? "one" : "all",
      scopePaper: seed.scope || INITIAL_SELECT_STATE.scopePaper,
      group: seed.group,
      combine: seed.combine,
      sort: seed.sort,
      expanded: seed.open,
      onlySelection: seed.view !== "whole",
    };
  });

  // Stable colors: a term keeps its color while it stays selected; freed colors are reused.
  const colors = useRef(new Map<string, number>());

  // Apply the seeded `terms` once the index and the catalog arrive.
  // Limitation: after a restore the slots are dense, so a gap left by a
  // removed term closes up.
  const termsSeeded = useRef(false);
  useEffect(() => {
    if (!index || schema.isLoading || schema.isError || !seed || termsSeeded.current) return;
    termsSeeded.current = true;
    colors.current = new Map(seed.terms.map((key, slot) => [key, slot]));
    const paperIds = index.papers.map((paper) => paper.paper_id);
    const knownPapers = new Set(paperIds);
    setState((current) => {
      const open = current.expanded.filter((id) => knownPapers.has(id));
      const scopePaper =
        current.scope === "one" && knownPapers.has(current.scopePaper)
          ? current.scopePaper
          : INITIAL_SELECT_STATE.scopePaper;
      return {
        ...current,
        scope: current.scope === "one" && knownPapers.has(current.scopePaper) ? "one" : "all",
        scopePaper,
        expanded: open,
        selection: selectionOfTermKeys(seed.terms, catalog, paperIds),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps — one-shot seed application.
  }, [index, schema.isLoading, schema.isError]);

  const [focus, setFocus] = useState<PaperTreeState | null>(() =>
    seed?.paper
      ? { paper: seed.paper, q: seed.q, field: seed.field, status: seed.status, sel: seed.sel }
      : null
  );

  const { name } = useTopicPapers(topicId);
  const terms: Term[] = useMemo(() => {
    if (!index) return [];
    return termsOf(state.selection, catalog, name);
  }, [catalog, index, name, state.selection]);

  const colorOf = useMemo(() => {
    const live = new Set(terms.map((term) => term.key));
    for (const key of [...colors.current.keys()]) if (!live.has(key)) colors.current.delete(key);
    for (const term of terms) {
      if (colors.current.has(term.key)) continue;
      const used = new Set(colors.current.values());
      let slot = 0;
      while (used.has(slot)) slot += 1;
      colors.current.set(term.key, slot);
    }
    return (term: Term): TermColor => TERM_COLORS[(colors.current.get(term.key) ?? 0) % TERM_COLORS.length];
  }, [terms]);

  // One matcher per paper (a Paper term matches every finding of its paper); cached so trees keep their state.
  const matchers = useMemo(() => new Map<string, ReturnType<typeof rowMatcher>>(), [index, state.combine, terms]);
  const matcherFor = (paperId: string) => {
    if (!index || terms.length === 0) return undefined;
    if (!matchers.has(paperId)) matchers.set(paperId, rowMatcher(terms, state.combine, paperId));
    return matchers.get(paperId);
  };

  const paperById = useMemo(() => {
    const map = new Map<string, PaperMeta>();
    for (const paper of manifestQuery.data?.papers ?? []) map.set(paper.paper_id, paper);
    return map;
  }, [manifestQuery.data]);

  useEffect(() => {
    if (focus && !state.expanded.includes(focus.paper)) setFocus(null);
  }, [focus, state.expanded]);

  const lastMirrored = useRef("");
  useEffect(() => {
    if (!onTableStateChange || !index || schema.isLoading || schema.isError) return;
    const slotOf = (key: string) => colors.current.get(key) ?? Number.MAX_SAFE_INTEGER;
    const snapshot: TableState = {
      terms: [...terms]
        .sort((a, b) => slotOf(a.key) - slotOf(b.key))
        .map((term) => term.key),
      open: state.expanded,
      scope: state.scope === "one" ? state.scopePaper : "",
      group: state.group,
      combine: state.combine,
      sort: state.sort,
      view: state.onlySelection ? "selection" : "whole",
      paper: focus?.paper ?? "",
      q: focus?.q ?? "",
      field: focus?.field ?? "all",
      status: focus?.status ?? "all",
      sel: focus?.sel ?? "",
    };
    const key = JSON.stringify(snapshot);
    if (lastMirrored.current === key) return;
    lastMirrored.current = key;
    onTableStateChange(snapshot);
  }, [onTableStateChange, index, schema.isLoading, schema.isError, state, focus, terms]);

  // A query has failed only while it holds nothing: a failed background read keeps what is shown.
  const runDataError =
    (manifestQuery.isError && !manifestQuery.data) ||
    groupsRead.vocabulariesFailed ||
    (groupsRead.isError && groupsRead.groups === undefined);
  const indexPending = indexQuery.isPending || runLabelsQuery.isPending || schema.isLoading || gate.isPending;

  return (
    <div>
      <h1 className="mt-6 font-bold text-2xl">Extracted data</h1>

      {runDataError && (
        <div className="mt-6 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          No extracted data is available for this topic yet.
        </div>
      )}

      {!runDataError && (indexPending || manifestQuery.isLoading) && (
        <LoadingState label="Loading extracted data" className="mt-6" />
      )}

      {!runDataError && indexQuery.isError && !indexQuery.data && (
        <div className="mt-6 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Could not load the paper index for this run.
        </div>
      )}

      {!runDataError && !indexPending && gate.error && (
        <ErrorState onRetry={gate.retry}>The extracted data could not be loaded.</ErrorState>
      )}

      {!runDataError && !indexPending && index && (
        <SchemaSelect
          index={index}
          readFailed={read.failed}
          catalog={catalog}
          state={state}
          setState={setState}
          terms={terms}
          colorOf={colorOf}
          approved={approved}
          nameOf={nameOf}
          topicId={topicId}
          withheld={withheldIds}
          renderPaper={(paperId) => {
            const reason = withheld?.get(paperId);
            if (reason) return <p className="p-3 text-sm text-muted-foreground">{withheldReason(reason)}</p>;
            const paper = paperById.get(paperId);
            if (!paper) return null;
            return (
              <PaperTree
                topicId={topicId}
                paper={paper}
                labels={runLabels}
                rowFilter={state.onlySelection ? matcherFor(paperId) : undefined}
                initialState={focus?.paper === paperId ? focus : undefined}
                onStateChange={setFocus}
              />
            );
          }}
        />
      )}
    </div>
  );
}

