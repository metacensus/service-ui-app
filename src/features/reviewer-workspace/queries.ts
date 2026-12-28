import { queryOptions } from "@tanstack/react-query";
import { is4xx, isUnserved } from "@/lib/apiClient";
import { fetchPdfFile } from "./data/pdfFile";

/** The PDF at `url`, as one query every page reading it shares: it is downloaded once. */
export const pdfFileQuery = (url: string) =>
  queryOptions({
    queryKey: ["pdf-file", url],
    queryFn: () => fetchPdfFile(url),
    staleTime: Infinity,
    retry: (count, error) => !is4xx(error) && !isUnserved(error) && count < 2,
  });
