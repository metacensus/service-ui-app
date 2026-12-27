"use client";

import { useMemo } from "react";
import type { AnalysisCell } from "@metacensus/library-api";
import { runFieldNames } from "@metacensus/library-ui";
import { useTopicPapers } from "@/features/papers";
import { useRun, useRunResults } from "../data/api-schema";
import { locateCell } from "../model/cells";

/** A cite as a reader names it: the paper's name and the field's label; the field's label alone until the results are read. */
export function useCiteLabels(topicId: string, runId: string | null, wanted: boolean): (cell: AnalysisCell) => string {
  const { name } = useTopicPapers(topicId);
  const read = useRunResults(topicId, runId, wanted);
  const run = useRun(topicId, runId);
  const loaded = useMemo(() => read.results.flatMap((result) => (result ? [result] : [])), [read.results]);
  return (cell) => {
    const entity = loaded.flatMap((result) => result.rows).find((row) => row.key === cell.rowId)?.entity ?? "";
    const field = runFieldNames(entity, [cell.field])[0];
    const place = run ? locateCell(loaded, cell, run) : null;
    return place ? `${name(place.paperId)}: ${field}` : field;
  };
}
