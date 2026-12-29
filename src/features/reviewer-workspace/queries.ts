import { queryOptions } from "@tanstack/react-query";
import { retryUnlessServed } from "@/lib/apiClient";
import { fetchPdfFile } from "./data/pdfFile";

export const pdfFileQuery = (url: string) =>
  queryOptions({
    queryKey: ["pdf-file", url],
    queryFn: () => fetchPdfFile(url),
    staleTime: Infinity,
    retry: retryUnlessServed,
  });
