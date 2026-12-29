import type { Evidence, Place, Source } from "@metacensus/library-ui";
import type { PdfAnchor } from "@metacensus/library-ui/pdf";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { PdfFile } from "../data/pdfFile";
import type { ReviewSource, ReviewTaskDetail, ReviewTasksDocument } from "../data/reviewIndex";
import { fetchManifest } from "../data/api";
import { questionField } from "./reviewTaskPage";
import { pdfFileState, type PaperPdf, type PdfFileState } from "../hooks/usePdfFile";
import { usePaperPdf } from "../hooks/usePaperPdf";
import { reviewerWorkspaceQueryKeys } from "../hooks/useRunSnapshot";
import { wordsOrEmpty } from "./display";
import type { Located } from "./pdfEvidence";
import { citedPage, declaredResolution, isQuote, locatedSentence, locateCited } from "./pdfEvidence";
import { pdfFileQuery } from "../queries";

export const questionSubject = (i: number) => `q-${i}`;

export const subjectQuestion = (subject: string | undefined) => {
  const i = Number(subject?.match(/^q-(\d+)$/)?.[1] ?? NaN);
  return Number.isInteger(i) ? i : null;
};

const sourcePlace = (i: number) => `src-${i}`;

/** The subject that says one cited source alone, for the passages a value's rules used. */
export const passageSubject = (i: number) => `passage-${i}`;

export function placeSource(doc: ReviewTasksDocument, place: string | undefined): ReviewSource | null {
  const i = Number(place?.match(/^src-(\d+)$/)?.[1] ?? NaN);
  return (Number.isInteger(i) && doc.evidence.sources[i]) || null;
}

const questionSources = (detail: ReviewTaskDetail, i: number) => [
  ...new Set(detail.questions[i].values.flatMap((value) => value.sources)),
];

const taskSources = (detail: ReviewTaskDetail) => [
  ...new Set(detail.questions.flatMap((_, i) => questionSources(detail, i))),
];

const taskPaths = (doc: ReviewTasksDocument, detail: ReviewTaskDetail) => [
  ...new Set(taskSources(detail).flatMap((i) => doc.evidence.sources[i].pdf ?? [])),
];

type ReviewEvidenceInputs = {
  files: Readonly<Record<string, PdfFile>>;
  /** Each cited source's anchor on its file, by `evidence.sources` index. */
  anchors: Readonly<Record<number, PdfAnchor>>;
  /** Each cited source the search left unmarked, by `evidence.sources` index. */
  unmarked?: Readonly<Record<number, Located>>;
  title: string;
  /** The paper's name, which each cited source carries. */
  cite: string;
};

/**
 * A review task's evidence as `ReviewLayout` reads it: a Source per PDF the
 * task cites, keyed by its file's sha256 once fetched and by its `pdf` path
 * until then; a Place per cited source; a Subject per question, linked to its
 * places in the question's order.
 */
export function reviewEvidence(
  doc: ReviewTasksDocument,
  detail: ReviewTaskDetail,
  { files, anchors, unmarked = {}, title, cite }: ReviewEvidenceInputs
): Evidence {
  const cited = taskSources(detail);
  const keyOf = (path: string) => files[path]?.sha256 ?? path;
  const sources = taskPaths(doc, detail).map(
    (path): Source => ({
      sha256: keyOf(path),
      title,
      cite,
      ...(files[path] ? { pdf: files[path] } : {}),
    })
  );
  const places = cited.map((i): Place => {
    const source = doc.evidence.sources[i];
    const page = citedPage(source);
    const anchor = anchors[i];
    if (!isQuote(source))
      return {
        id: sourcePlace(i),
        source: keyOf(source.pdf ?? ""),
        describes: locatedSentence(source, { how: "unsearched" }),
        resolution: "approximate",
      };
    if (unmarked[i])
      return {
        id: sourcePlace(i),
        source: keyOf(source.pdf ?? ""),
        describes: `“${source.quote}” ${locatedSentence(source, unmarked[i])}`,
        resolution: "approximate",
      };
    return {
      id: sourcePlace(i),
      source: keyOf(source.pdf ?? ""),
      page,
      quote: source.quote,
      ...(anchor
        ? { anchor, resolution: declaredResolution(source) }
        : { resolution: page === undefined ? "missing" : "page" }),
    };
  });
  return {
    sources,
    places,
    subjects: [
      ...detail.questions.map((question, i) => ({
        id: questionSubject(i),
        text: wordsOrEmpty(question.values[0]?.value),
        label: questionField(question),
      })),
      ...cited.map((i) => ({ id: passageSubject(i), text: doc.evidence.sources[i].quote, label: "passage" })),
    ],
    links: [
      ...detail.questions.flatMap((_, i) =>
        questionSources(detail, i).map((s) => ({ subject: questionSubject(i), place: sourcePlace(s) }))
      ),
      ...cited.map((i) => ({ subject: passageSubject(i), place: sourcePlace(i) })),
    ],
  };
}

export const tookPublicationFile = (paperPdf: PaperPdf, sources: readonly ReviewSource[]) =>
  typeof paperPdf === "object" && !!paperPdf.fromPublication && sources.some((s) => !s.pdf);

export type PaperState = "loading" | "missing" | "failed" | "ready";

/** Whether the paper's files are still loading, failed to load, known missing, or ready: a failed manifest fails them all. */
export function paperState(manifest: "pending" | "error" | "ready", paperPending: boolean, states: PdfFileState[]): PaperState {
  if (manifest === "error") return "failed";
  if (manifest === "pending" || paperPending || states.includes("loading")) return "loading";
  if (states.some((s) => typeof s !== "string")) return "ready";
  return states.includes("failed") ? "failed" : "missing";
}

/**
 * The task's evidence, built as its PDF files arrive and each cited source's
 * anchor is measured on its file. `paper` says whether the files are still
 * loading, known missing, or failed to load.
 */
export function useReviewEvidence(
  topicId: string,
  runId: string,
  task: ReviewTasksDocument,
  detail: ReviewTaskDetail,
  cite: string
): { evidence: Evidence; paper: PaperState; fromPublication: boolean } {
  const queryClient = useQueryClient();
  const manifest = useQuery({
    queryKey: reviewerWorkspaceQueryKeys.manifest(runId),
    queryFn: () => fetchManifest(queryClient, topicId, runId),
  });
  const meta = manifest.data?.papers.find((p) => p.paper_id === task.paper_id);
  const title = meta?.title ?? "";
  // Every source a run's result cites is in the paper's file: the one the
  // manifest routes, or else the publication's.
  const paperPdf = usePaperPdf(meta);
  const pdf = typeof paperPdf === "object" ? paperPdf.url : undefined;
  const doc = useMemo(
    () =>
      pdf
        ? { ...task, evidence: { ...task.evidence, sources: task.evidence.sources.map((s) => ({ ...s, pdf: s.pdf ?? pdf })) } }
        : task,
    [task, pdf]
  );
  const paths = useMemo(() => taskPaths(doc, detail), [doc, detail]);
  const states = useQueries({
    queries: paths.map(pdfFileQuery),
    combine: (results) => results.map(pdfFileState),
  });
  const files = useMemo(
    () =>
      Object.fromEntries(
        paths.flatMap((path, k) => (typeof states[k] === "string" ? [] : [[path, states[k]]]))
      ) as Record<string, PdfFile>,
    [paths, states]
  );

  // A measurement counts only for the source and file it was taken on; each lands as it arrives, and a task left stops the rest.
  const [measured, setMeasured] = useState<
    Record<number, { source: ReviewSource; file: PdfFile; located: Located }>
  >({});
  useEffect(() => {
    const abort = new AbortController();
    setMeasured({});
    for (const index of taskSources(detail)) {
      const source = doc.evidence.sources[index];
      const file = source.pdf ? files[source.pdf] : undefined;
      if (!file) continue;
      locateCited(source, file, abort.signal).then(
        (located) => {
          if (!abort.signal.aborted) setMeasured((all) => ({ ...all, [index]: { source, file, located } }));
        },
        () => undefined,
      );
    }
    return () => abort.abort();
  }, [doc, detail, files]);
  // A measurement counts only while its source and file are still the task's.
  const current = useMemo(
    () =>
      Object.entries(measured).flatMap(([index, { source, file, located }]) =>
        doc.evidence.sources[Number(index)] === source && source.pdf && files[source.pdf] === file ? [{ index, located }] : []
      ),
    [measured, doc, files]
  );
  const anchors = useMemo(
    () => Object.fromEntries(current.flatMap(({ index, located }) => (located.how === "marked" ? [[index, located.anchor]] : []))) as Record<number, PdfAnchor>,
    [current]
  );
  const unmarked = useMemo(
    () => Object.fromEntries(current.flatMap(({ index, located }) => (located.how === "several" || located.how === "unread" ? [[index, located]] : []))) as Record<number, Located>,
    [current]
  );

  const evidence = useMemo(
    () => reviewEvidence(doc, detail, { files, anchors, unmarked, title, cite }),
    [doc, detail, files, anchors, unmarked, title, cite]
  );
  const paper = paperState(
    manifest.isPending ? "pending" : manifest.isError ? "error" : "ready",
    !!meta && paperPdf === "loading",
    paperPdf === "failed" || paperPdf === "missing" ? [...states, paperPdf] : states
  );
  return { evidence, paper, fromPublication: tookPublicationFile(paperPdf, task.evidence.sources) };
}
