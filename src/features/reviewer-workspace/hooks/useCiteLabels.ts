"use client";

import { useMemo } from "react";
import type { AnalysisCell } from "@metacensus/library-api";
import { useTopicPapers } from "@/features/papers";
import { useRun, useRunResults } from "../data/api-schema";
import { NO_LABELS } from "../data/api";
import { fieldLabel } from "../model/drilldown/groupedFindings";
import { locateCell } from "../model/cells";
import { useRunSnapshot } from "./useRunSnapshot";

/** A cite as a reader names it: the paper's name and the field's label; the field's label alone until the results are read. */
export function useCiteLabels(topicId: string, runId: string | null, wanted: boolean): (cell: AnalysisCell) => string {
  const { runLabelsQuery } = useRunSnapshot(topicId);
  const { name } = useTopicPapers(topicId);
  const read = useRunResults(topicId, runId, wanted);
  const run = useRun(topicId, runId);
  const loaded = useMemo(() => read.results.flatMap((result) => (result ? [result] : [])), [read.results]);
  const labels = runLabelsQuery.data ?? NO_LABELS;
  return (cell) => {
    const field = fieldLabel(labels, cell.field);
    const place = run ? locateCell(loaded, cell, run) : null;
    return place ? `${name(place.paperId)}: ${field}` : field;
  };
}
