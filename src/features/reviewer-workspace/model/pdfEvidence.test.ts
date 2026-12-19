import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PdfAnchor } from "@metacensus/library-ui/pdf";
import type { PdfFile } from "../data/pdfFile";
import type { ProvSource } from "../types";

const geometry = vi.hoisted(() => vi.fn());
const finding = vi.hoisted(() => vi.fn());
vi.mock("@metacensus/library-ui/pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@metacensus/library-ui/pdf")>()),
  pdfPageGeometry: geometry,
  findInPdf: finding,
}));

import {
  locateCited,
  locatedSentence,
  locateQuote,
  CITED_MARK,
  citedAnchor,
  citedPage,
  declaredResolution,
  pdfEvidence,
} from "./pdfEvidence";

const letter = { view: [0, 0, 612, 792], rotate: 0 };
const file: PdfFile = { data: new Uint8Array(), sha256: "abc" };
const rect = { x: 0.25, y: 0.5, w: 0.5, h: 0.25 };

const source = (overrides: Partial<ProvSource>): ProvSource => ({
  quote: "12 of 40 patients",
  location: "sections/results.md",
  page: 7,
  highlight: [{ page: 2, rects: [rect] }],
  ...overrides,
});

const selectors = (anchor: Awaited<ReturnType<typeof citedAnchor>>) =>
  anchor?.target.selector;

beforeEach(() => {
  geometry.mockReset();
  geometry.mockResolvedValue(letter);
});

describe("citedAnchor, for a source with no region", () => {
  const anchor = { "@context": "http://www.w3.org/ns/anno.jsonld", type: "Annotation", target: { source: { sha256: "abc" }, selector: [] } } as PdfAnchor;
  const bare = source({ highlight: undefined });

  it("takes the first place its quote is found in the file", async () => {
    finding.mockImplementation(async function* () {
      yield { page: 3, matches: [anchor] };
    });
    expect(await citedAnchor(bare, file)).toBe(anchor);
    expect(finding).toHaveBeenCalledWith(file, "12 of 40 patients", { signal: undefined });
  });

  it("has no anchor where the file does not hold the quote, or the source has none", async () => {
    finding.mockImplementation(async function* () {
      yield* [];
    });
    expect(await citedAnchor(bare, file)).toBeUndefined();
    finding.mockClear();
    expect(await citedAnchor(source({ highlight: undefined, quote: " " }), file)).toBeUndefined();
    expect(finding).not.toHaveBeenCalled();
  });
});

describe("citedAnchor", () => {
  it("measures an exact source's rects on its page, with its quote, on the file in hand", async () => {
    const anchor = await citedAnchor(source({ resolution: "exact" }), file);

    expect(geometry).toHaveBeenCalledWith(file, 2);
    expect(anchor).toEqual({
      "@context": "http://www.w3.org/ns/anno.jsonld",
      type: "Annotation",
      target: {
        source: { sha256: "abc" },
        selector: [
          {
            type: "PdfQuadSelector",
            quads: [
              { page: 2, points: [153, 198, 459, 198, 459, 396, 153, 396] },
            ],
          },
          { type: "TextQuoteSelector", exact: "12 of 40 patients" },
        ],
      },
    });
  });

  it("measures rects on a rotated page as fractions of the page as displayed", async () => {
    geometry.mockResolvedValue({ ...letter, rotate: 90 });

    const anchor = await citedAnchor(source({ resolution: "exact" }), file);

    expect(selectors(anchor)?.[0]).toEqual({
      type: "PdfQuadSelector",
      quads: [{ page: 2, points: [459, 198, 459, 594, 306, 594, 306, 198] }],
    });
  });

  it("names a region with no quote by its quads alone", async () => {
    const anchor = await citedAnchor(source({ quote: " " }), file);

    expect(selectors(anchor)).toHaveLength(1);
  });

  it("has no anchor when the file lacks the page", async () => {
    geometry.mockResolvedValue(undefined);

    expect(await citedAnchor(source({ resolution: "exact" }), file)).toBeUndefined();
  });

  it.each(["page_only", "not_resolved_for_demo"] as const)(
    "reads nothing for a %s source",
    async (kind) => {
      expect(await citedAnchor(source({ resolution: kind }), file)).toBeUndefined();
      expect(geometry).not.toHaveBeenCalled();
    }
  );

  it("has no anchor when the read rejects", async () => {
    geometry.mockRejectedValue(new Error("invalid"));

    expect(await citedAnchor(source({ resolution: "exact" }), file)).toBeUndefined();
  });
});

describe("pdfEvidence", () => {
  const anchor: PdfAnchor = {
    "@context": "http://www.w3.org/ns/anno.jsonld",
    type: "Annotation",
    target: { source: { sha256: "abc" }, selector: [] },
  };

  it("marks an exact source's anchor and jumps to it", () => {
    const { resolution, marks, target } = pdfEvidence(
      source({ resolution: "exact" }),
      anchor
    );

    expect(resolution).toBe("exact");
    expect(target).toEqual({ mark: CITED_MARK });
    expect(marks).toEqual([
      {
        id: CITED_MARK,
        label: "Cited passage: 12 of 40 patients",
        look: "fill",
        anchor,
      },
    ]);
  });

  it.each(["partial_quote", "table_region"] as const)(
    "marks a %s source as approximate",
    (kind) => {
      const { resolution, marks } = pdfEvidence(
        source({ resolution: kind }),
        anchor
      );

      expect(resolution).toBe("approximate");
      expect(marks.map(({ look }) => look)).toEqual(["dashed"]);
    }
  );

  it("opens at the cited page, with no mark, when there is no anchor", () => {
    expect(pdfEvidence(source({ resolution: "exact" }))).toEqual({
      resolution: "page",
      marks: [],
      target: { page: 2 },
    });
  });

  it("names a region with no quote by what it is", () => {
    const [mark] = pdfEvidence(source({ quote: " " }), anchor).marks;

    expect(mark.label).toBe("Cited region");
  });

  it("has nowhere to open for no source", () => {
    expect(pdfEvidence(null)).toEqual({ resolution: "missing", marks: [] });
  });
});

describe("declaredResolution", () => {
  it("reads a source with no resolution as approximate", () => {
    expect(declaredResolution(source({}))).toBe("approximate");
  });

  it("reads page_only as page", () => {
    expect(declaredResolution(source({ resolution: "page_only" }))).toBe("page");
  });
});

describe("citedPage", () => {
  it("is the first highlight with rects, else the first", () => {
    expect(
      citedPage(
        source({
          highlight: [
            { page: 1, rects: [] },
            { page: 3, rects: [rect] },
          ],
        })
      )
    ).toBe(3);
    expect(citedPage(source({ highlight: [{ page: 4, rects: [] }] }))).toBe(4);
    expect(citedPage(null)).toBeUndefined();
  });
});

describe("locateQuote", () => {
  const one = { "@context": "http://www.w3.org/ns/anno.jsonld", type: "Annotation", target: { source: { sha256: "abc" }, selector: [] } } as PdfAnchor;
  const two = { ...one } as PdfAnchor;
  const matches = (...pages: PdfAnchor[][]) =>
    finding.mockImplementation(async function* () {
      for (const [i, found] of pages.entries()) yield { page: i + 1, matches: found };
    });

  it("marks a quote found in exactly one place", async () => {
    matches([one]);
    expect(await locateQuote(source({ highlight: undefined }), file)).toEqual({ how: "marked", anchor: one });
  });

  it("marks none when the words lie in several places, on a page or across pages", async () => {
    matches([one, two]);
    expect(await locateQuote(source({}), file)).toEqual({ how: "several" });
    matches([one], [two]);
    expect(await locateQuote(source({}), file)).toEqual({ how: "several" });
  });

  it("says none when the words are not in the file", async () => {
    matches();
    expect(await locateQuote(source({}), file)).toEqual({ how: "none" });
  });

  it("does not search a table or a figure for words", async () => {
    finding.mockClear();
    expect(await locateQuote({ ...source({}), kind: "Table" }, file)).toEqual({ how: "unsearched" });
    expect(await locateQuote({ ...source({}), kind: "Figure" }, file)).toEqual({ how: "unsearched" });
    expect(finding).not.toHaveBeenCalled();
  });

  it("hands the search its abort signal", async () => {
    matches([one]);
    const { signal } = new AbortController();
    await locateQuote(source({}), file, signal);
    expect(finding).toHaveBeenLastCalledWith(file, "12 of 40 patients", { signal });
  });
});

describe("a file that will not read", () => {
  const broken = () =>
    finding.mockImplementation(async function* () {
      throw new Error("Invalid PDF structure.");
    });

  it("is an outcome of its own, and nothing is thrown", async () => {
    broken();
    await expect(locateQuote(source({}), file)).resolves.toEqual({ how: "unread" });
    await expect(locateCited(source({ highlight: undefined }), file)).resolves.toEqual({ how: "unread" });
  });

  it("stays an abort when the caller aborted", async () => {
    broken();
    const abort = new AbortController();
    abort.abort();
    await expect(locateQuote(source({}), file, abort.signal)).rejects.toThrow("Invalid PDF structure.");
  });

  it("leaves a table or figure unsearched, since no file is read for it", async () => {
    broken();
    await expect(locateQuote({ ...source({}), kind: "Table" }, file)).resolves.toEqual({ how: "unsearched" });
  });
});

describe("locatedSentence", () => {
  const quote = source({});
  const table = { ...source({}), kind: "Table", location: "Table 2, Results" };

  it("says each outcome in a sentence that is true of a quote and of a table", () => {
    expect(locatedSentence(quote, undefined)).toBe("Searching the paper…");
    expect(locatedSentence(quote, { how: "none" })).toBe("These words aren't in the paper's text.");
    expect(locatedSentence(quote, { how: "nopdf" })).toBe("This paper has no PDF to search.");
    expect(locatedSentence(table, { how: "nopdf" })).toBe("This paper has no PDF to search.");
    expect(locatedSentence(quote, { how: "unread" })).toBe("The PDF couldn't be read, so these words weren't searched for.");
    expect(locatedSentence(table, { how: "unread" })).not.toMatch(/words/);
    expect(locatedSentence(table, { how: "unsearched" })).toBe("This is a table (Table 2, Results); it isn't marked in the PDF.");
  });
});
