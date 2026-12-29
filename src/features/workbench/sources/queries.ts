import { queryOptions } from "@tanstack/react-query";
import { findInPdf, type PdfSource } from "@metacensus/library-ui/pdf";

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
