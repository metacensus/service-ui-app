import type { Resolution } from "@metacensus/library-ui";
import {
  findInPdf,
  pdfPageGeometry,
  quadsFromFractions,
  type PdfAnchor,
  type PdfMark,
  type PdfTarget,
} from "@metacensus/library-ui/pdf";
import "@/features/pdf-reader";
import type { PdfFile } from "../data/pdfFile";
import type { ProvSource, ResolutionKind } from "../types";
import type { Passage } from "./valueRules";

/** What the reader shows for one cited source: how it lands, its marks, and
 *  where the paper opens. */
export type PdfEvidence = {
  resolution: Resolution;
  marks: PdfMark[];
  target?: PdfTarget;
};

export const CITED_MARK = "cited";

const RESOLUTION: Record<ResolutionKind, Resolution> = {
  exact: "exact",
  partial_quote: "approximate",
  table_region: "approximate",
  page_only: "page",
  not_resolved_for_demo: "page",
};

/** The page the source cites: its first highlight with rects, else its first. */
export function citedPage(source: ProvSource | null): number | undefined {
  const highlight = source?.highlight ?? [];
  return (
    highlight.find((entry) => entry.rects.length > 0)?.page ??
    highlight[0]?.page
  );
}

/** How the export says the source lands; no resolution reads as approximate. */
export function declaredResolution(source: ProvSource | null): Resolution {
  return source?.resolution ? RESOLUTION[source.resolution] : "approximate";
}

/** What looking for a cited passage in the file came to. */
export type Located =
  | { how: "marked"; anchor: PdfAnchor }
  /** Its words lie in more than one place, so none is marked. */
  | { how: "several" }
  | { how: "none" }
  /** A table or figure: only a quote is searched for. */
  | { how: "unsearched" }
  /** The export cites a page and no region. */
  | { how: "page" }
  /** The paper has no PDF on record to search. */
  | { how: "nopdf" }
  /** The PDF did not download or would not read, so nothing was searched. */
  | { how: "unread" };

/** Only a quote is searched for as words; a table or figure is shown by its place. */
export const isQuote = (source: Passage | null) => !source || source.kind === undefined || source.kind === "Quote";

/** One sentence for what looking for `source` in the paper came to. */
export function locatedSentence(source: Passage, located: Located | undefined): string {
  switch (located?.how) {
    case undefined:
      return "Searching the paper…";
    case "marked":
      return "Marked in the paper.";
    case "several":
      return "These words appear in more than one place in the paper, so none is marked.";
    case "unsearched":
      return `This is a ${(source.kind ?? "table or figure").toLowerCase()} (${source.location || "no place given"}); it isn't marked in the PDF.`;
    case "page":
      return "Only its page is cited.";
    case "nopdf":
      return "This paper has no PDF to search.";
    case "unread":
      return isQuote(source)
        ? "The PDF couldn't be read, so these words weren't searched for."
        : "The PDF couldn't be read, so this passage wasn't looked for in it.";
    case "none":
      return "These words aren't in the paper's text.";
  }
}

/**
 * Where the source's quote lies in the file's text, as the reader's own find
 * reads it: marked only where it lies in exactly one place. Only a quote is
 * searched for; a table or figure is not.
 */
export async function locateQuote(
  source: Passage | null,
  file: PdfFile,
  signal?: AbortSignal
): Promise<Located> {
  if (!isQuote(source)) return { how: "unsearched" };
  const quote = source?.quote.trim();
  if (!quote) return { how: "none" };
  let first: PdfAnchor | undefined;
  try {
    for await (const { matches } of findInPdf(file, quote, { signal })) {
      for (const match of matches) {
        if (first) return { how: "several" };
        first = match;
      }
    }
  } catch (error) {
    // An abort is the caller's; a file that will not read is an outcome.
    if (signal?.aborted) throw error;
    return { how: "unread" };
  }
  return first ? { how: "marked", anchor: first } : { how: "none" };
}

/**
 * The export's highlight, page fractions of the displayed page, as an anchor
 * on the file in hand, measured on its own pages' geometry; the quote rides
 * along as a TextQuoteSelector. `undefined` for a page-only source, one whose
 * rects fall on no page of the file, or a file that will not read. This
 * module imports `@/features/pdf-reader`, which runs `configurePdf` before any
 * read.
 */
export async function citedAnchor(
  source: ProvSource | null,
  file: PdfFile,
  signal?: AbortSignal
): Promise<PdfAnchor | undefined> {
  if (declaredResolution(source) === "page") return undefined;
  const highlight = (source?.highlight ?? []).filter(
    ({ rects }) => rects.length > 0
  );
  try {
    const quads = (
      await Promise.all(
        highlight.map(async ({ page, rects }) => {
          const geometry = await pdfPageGeometry(file, page);
          if (!geometry) return [];
          return quadsFromFractions(rects, geometry).map((points) => ({
            page,
            points,
          }));
        })
      )
    ).flat();
    // A source the API gives carries no region: its quote is searched for in the file.
    if (quads.length === 0) {
      if (highlight.length > 0) return undefined;
      const located = await locateQuote(source, file, signal);
      return located.how === "marked" ? located.anchor : undefined;
    }

    const quote = source?.quote.trim();
    return {
      "@context": "http://www.w3.org/ns/anno.jsonld",
      type: "Annotation",
      target: {
        source: { sha256: file.sha256 },
        selector: [
          { type: "PdfQuadSelector", quads },
          ...(quote ? [{ type: "TextQuoteSelector" as const, exact: quote }] : []),
        ],
      },
    };
  } catch {
    return undefined;
  }
}

/** What looking for the cited passage in the file came to, whether its region came with the export or only its words. */
export async function locateCited(
  source: ProvSource | null,
  file: PdfFile,
  signal?: AbortSignal
): Promise<Located> {
  if (declaredResolution(source) === "page") return { how: "page" };
  const region = (source?.highlight ?? []).some(({ rects }) => rects.length > 0);
  if (!region) return locateQuote(source, file, signal);
  const anchor = await citedAnchor(source, file, signal);
  return anchor ? { how: "marked", anchor } : { how: "none" };
}

/**
 * What the reader shows for `source` given its anchor: the mark and a jump to
 * it, or, with none, the cited page alone. No page to cite is `missing`.
 */
export function pdfEvidence(
  source: ProvSource | null,
  anchor?: PdfAnchor
): PdfEvidence {
  const page = citedPage(source);
  if (!anchor) {
    return page === undefined
      ? { resolution: "missing", marks: [] }
      : { resolution: "page", marks: [], target: { page } };
  }
  const resolution = declaredResolution(source);
  const quote = source?.quote.trim();
  return {
    resolution,
    marks: [
      {
        id: CITED_MARK,
        anchor,
        label: quote ? `Cited passage: ${quote}` : "Cited region",
        look: resolution === "exact" ? "fill" : "dashed",
      },
    ],
    target: { mark: CITED_MARK },
  };
}
