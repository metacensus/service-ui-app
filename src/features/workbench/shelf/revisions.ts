import { revisionQuery } from "./queries";
import { useQueries } from "@tanstack/react-query";
import type { Analysis, AnalysisSpec } from "@metacensus/library-api";

/** The revision each analysis ran from, once read, each revision read once. */
export function useRevisions(topicId: string, analyses: readonly Analysis[]): (analysis: Analysis) => AnalysisSpec | undefined {
  const wanted = [...new Map(analyses.map((a) => [`${a.analysisSpecId} ${a.specRevision}`, a])).values()];
  const read = useQueries({ queries: wanted.map((a) => revisionQuery(topicId, a.analysisSpecId, a.specRevision)) });
  const by = new Map(read.flatMap((q) => (q.data ? [[`${q.data.id} ${q.data.revision}`, q.data] as const] : [])));
  return (analysis) => by.get(`${analysis.analysisSpecId} ${analysis.specRevision}`);
}
