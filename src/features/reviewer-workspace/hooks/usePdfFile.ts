import { useQuery, type QueryObserverResult } from "@tanstack/react-query";
import { is4xx, isUnserved } from "@/lib/apiClient";
import { fetchPdfFile, type PdfFile } from "../data/pdfFile";

/** The PDF at `url`, as one query every page reading it shares: it is downloaded once. */
export const pdfFileQuery = (url: string) => ({
  queryKey: ["pdf-file", url],
  queryFn: () => fetchPdfFile(url),
  staleTime: Infinity,
  retry: (count: number, error: Error) => !is4xx(error) && !isUnserved(error) && count < 2,
});

/** A PDF's state: its file, still `loading`, `missing` where none is served, or `failed` to load. */
export type PdfFileState = PdfFile | "loading" | "missing" | "failed";

export const pdfFileState = (result: QueryObserverResult<PdfFile | null>): PdfFileState =>
  result.isPending ? "loading" : result.isError ? "failed" : (result.data ?? "missing");

/**
 * A paper's PDF as its caller has found it: the file's URL, or why there is none yet.
 * `fromPublication` is set where the run recorded no file and the URL is the publication's first.
 */
export type PaperPdf = { url: string; fromPublication?: true } | Exclude<PdfFileState, PdfFile>;

/** The state of the paper's PDF: fetched only where it has a URL. */
export function usePdfFile(pdf: PaperPdf): PdfFileState {
  const found = typeof pdf === "object";
  const state = pdfFileState(useQuery({ ...pdfFileQuery(found ? pdf.url : ""), enabled: found }));
  return found ? state : pdf;
}
