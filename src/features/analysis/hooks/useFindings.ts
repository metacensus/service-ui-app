import { useQueries, useQuery } from "@tanstack/react-query";
import { RunPaper_Outcome, type Run } from "@metacensus/library-api";
import { judgmentsQuery, resultQuery, resultsQuery, reviewSetsQuery, useRunSelection } from "@/features/extraction";
import { papersQuery, useTopicPapers } from "@/features/papers";
import { agreement, type Agreement, type PaperResult } from "../model/findings";

export type FoundPaper = PaperResult & { title: string; publicationId?: string; publicationFileId: string };

export type Findings = { run: Run; papers: FoundPaper[]; agreed: Agreement };

/** The run the address names, else the topic's newest sealed run. `data` is `null` for a topic with none, and `why` says why. */
export function useFindings(topicId: string) {
  const selected = useRunSelection(topicId);
  const run = selected.data?.run;
  const runId = run?.id ?? "";
  const sets = useQuery({ ...reviewSetsQuery(topicId, runId), enabled: runId !== "" });
  const summaries = useQuery({ ...resultsQuery(topicId, runId), enabled: runId !== "" });
  const results = useQueries({
    queries: (summaries.data ?? []).map((s) => resultQuery(topicId, runId, s.id)),
  });
  const judgments = useQuery({ ...judgmentsQuery(topicId, runId), enabled: runId !== "" });
  const papers = useQuery(papersQuery(topicId));
  const { name } = useTopicPapers(topicId);

  // A result that fails to read leaves its paper out; the section waits on every other read.
  const reads = [selected, sets, summaries, judgments, papers];
  const failed = reads.find((r) => r.isError);
  const none = run === null;
  const ready = !none && reads.every((r) => r.isSuccess) && results.every((r) => !r.isPending);

  const data = (): Findings | null | undefined => {
    if (none) return null;
    if (!ready || !run) return undefined;
    const read = new Map(summaries.data!.map((s, i) => [s.paperId, results[i]!]));
    const listed = new Map(papers.data!.map((p) => [p.id, p]));
    return {
      run,
      papers: run.papers.map((p) => ({
        paperId: p.paperId,
        name: name(p.paperId),
        title: listed.get(p.paperId)?.publication.title ?? p.paperId,
        result: read.get(p.paperId)?.data,
        unread:
          p.outcome === RunPaper_Outcome.Failed ? "failed" : read.get(p.paperId)?.isError ? "unreadable" : undefined,
        publicationId: listed.get(p.paperId)?.publicationId,
        publicationFileId: p.publicationFileId,
      })),
      agreed: agreement(sets.data!, judgments.data!),
    };
  };

  return {
    data: failed ? undefined : data(),
    why: selected.data?.why,
    error: failed?.error,
    isPending: !failed && !none && !ready,
    isFetching: reads.some((r) => r.isFetching) || results.some((r) => r.isFetching),
    refetch: () => reads.filter((r) => r.isError).forEach((r) => void r.refetch()),
  };
}
