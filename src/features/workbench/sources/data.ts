import "@/features/pdf-reader";
import { useEffect, useMemo, useState } from "react";
import { queryOptions, useIsFetching, useQuery } from "@tanstack/react-query";
import { findInPdf, type PdfSource } from "@metacensus/library-ui/pdf";
import { fileSource, filesQuery } from "@/features/paper/files";
import { papersQuery, useTopicPapers } from "@/features/papers";
import { runsQuery } from "@/features/extraction";
import { useStudyData } from "../studies/useStudyData";
import type { SourceContext, SourceReads } from "./model";

/** The file a run read for a paper, as the publication's file route serves it. */
export type PaperFile = { publicationId: string; publicationFileId: string };

export type SourceData = SourceContext & {
  name: (paperId: string) => string;
  /** The file the run read for the paper; none where the run did not record it. */
  fileOf: (paperId: string) => PaperFile | undefined;
  /** The reads have started and ended, so a reference that has not resolved will not. */
  settled: boolean;
};

// The reads below, by their query keys' heads: the run, its vocabularies, its results, and the papers.
const READS = new Set(["runs", "run-vocabularies", "run-results", "run-result", "papers"]);
// Between one read ending and the next it starts, no read is in flight for a moment.
const QUIET_MS = 100;

/** What sourced values resolve against: the analysis, and the run's frame,
 *  papers and the results of `paperIds`, read as the studies read them once
 *  `wanted`, when the member first reaches a sourced value. */
export function useSourceData({ topicId, runId, schemaVersion, analysis, paperIds }: SourceReads, wanted: boolean): SourceData {
  const runs = useQuery({ ...runsQuery(topicId), enabled: wanted && runId !== undefined });
  const run = wanted ? runs.data?.find((r) => r.id === runId) : undefined;
  const data = useStudyData(topicId, runId, run ? (paperIds ?? run.papers.map((p) => p.paperId)) : [], schemaVersion);
  const { name } = useTopicPapers(topicId);
  const papers = useQuery({ ...papersQuery(topicId), enabled: run !== undefined });
  const fetching = useIsFetching({ predicate: ({ queryKey }) => queryKey[1] === topicId && READS.has(String(queryKey[0])) });
  const [settled, setSettled] = useState(false);
  const quiet = wanted && runs.isFetched && fetching === 0;
  useEffect(() => {
    if (!quiet) return setSettled(false);
    const timer = setTimeout(() => setSettled(true), QUIET_MS);
    return () => clearTimeout(timer);
  }, [quiet]);
  return {
    ...data,
    name,
    analysis,
    run,
    settled,
    fileOf: (paperId) => {
      const publicationFileId = run?.papers.find((p) => p.paperId === paperId)?.publicationFileId;
      const publicationId = papers.data?.find((p) => p.id === paperId)?.publicationId;
      return publicationId && publicationFileId ? { publicationId, publicationFileId } : undefined;
    },
  };
}

/** The file as the reader opens it, its digest read from the publication's files; none where the publication no longer lists it. */
export function usePaperSource({ publicationId, publicationFileId }: PaperFile) {
  const files = useQuery(filesQuery(publicationId));
  const sha256 = files.data?.find((f) => f.id === publicationFileId)?.sha256;
  const source = useMemo(() => sha256 && fileSource(publicationId, publicationFileId, sha256), [publicationId, publicationFileId, sha256]);
  return { ...files, source: source || undefined };
}

/** The first place in the file that holds what is sought, trying each in
 *  order: a result's evidence is the engine's rendering of the paper, so its
 *  place is found by searching the PDF. None when no term is found. */
export const passageQuery = (source: Extract<PdfSource, { url: string }>, sought: readonly string[]) =>
  queryOptions({
    queryKey: ["workbench-passage", source.url, ...sought],
    queryFn: async () => {
      for (const query of sought)
        for await (const { matches } of findInPdf(source, query)) if (matches[0]) return matches[0];
      return null;
    },
    staleTime: Infinity,
    retry: false,
  });
