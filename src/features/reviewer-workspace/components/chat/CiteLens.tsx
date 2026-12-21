"use client";

// A cited cell opened on its passage, in the same evidence view the Data table's findings use.

import { useEffect, useMemo, useState } from "react";
import { Dialog, Notice } from "@metacensus/library-ui";
import type { AnalysisCell } from "@metacensus/library-api";
import { rowsOf } from "../../data/api";
import { useRun, useRunResults } from "../../data/api-schema";
import { useRunSnapshot } from "../../hooks/useRunSnapshot";
import { locateCell } from "../../model/cells";
import { readerOf } from "../../model/drilldown/shape";
import { NO_LABELS } from "../../data/api";
import type { ProvSource } from "../../types";
import CleanEvidence from "../data/drilldown/CleanEvidence";

export function CiteLens({ topicId, cell, onClose }: { topicId: string; cell: AnalysisCell | null; onClose: () => void }) {
  const { runId, manifestQuery, runLabelsQuery } = useRunSnapshot(topicId);
  const read = useRunResults(topicId, runId, cell !== null);
  const run = useRun(topicId, runId);
  const [activeSource, setActiveSource] = useState<ProvSource | null>(null);
  // A source picked on one cite does not carry over to the next.
  useEffect(() => setActiveSource(null), [cell]);
  const loaded = read.results.flatMap((result) => (result ? [result] : []));
  const complete = loaded.length === read.results.length && read.results.length > 0;

  const place = useMemo(() => (cell && run ? locateCell(loaded, cell, run) : null), [cell, loaded, run]);
  const result = place ? loaded.find((r) => r.paperId === place.paperId) : undefined;
  const rowsByIndex = useMemo(() => new Map((result && run ? rowsOf(result, run) : []).map((row) => [row.row_index, row])), [result, run]);
  const reader = run && result ? readerOf(run, result.schemaVersion) : "schema";
  const paper = place ? manifestQuery.data?.papers.find((p) => p.paper_id === place.paperId) : undefined;

  let body;
  if (!cell) body = null;
  else if (place && paper && rowsByIndex.has(place.rowIndex)) {
    body = (
      <CleanEvidence
        paper={paper}
        selection={{ kind: "row", paperId: place.paperId, rowIndex: place.rowIndex, field: place.field }}
        rowsByIndex={rowsByIndex}
        labels={runLabelsQuery.data ?? NO_LABELS}
        reader={reader}
        activeSource={activeSource}
        onSourceSelect={setActiveSource}
        onClose={onClose}
      />
    );
  } else if (read.failed) {
    body = <Notice tone="alert">The run&apos;s results could not be read, so this passage cannot be shown. Close this and try again.</Notice>;
  } else if (complete) {
    body = <Notice tone="info">This value is not in the run&apos;s results, so its passage cannot be shown.</Notice>;
  } else {
    body = <p role="status" className="text-sm text-muted-foreground">Finding the passage…</p>;
  }

  return (
    <Dialog open={cell !== null} onClose={onClose} title="Cited passage">
      {body}
    </Dialog>
  );
}
