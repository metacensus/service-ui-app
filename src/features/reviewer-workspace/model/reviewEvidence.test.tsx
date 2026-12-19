import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PdfAnchor } from "@metacensus/library-ui/pdf";
import type { PdfFile } from "../data/pdfFile";
import type { ReviewSource, ReviewTaskDetail, ReviewTasksDocument } from "../data/reviewIndex";
import { filesQuery } from "@/features/paper";
import { apiClient } from "@/lib/apiClient";
import { fetchManifest } from "../data/api";
import { usePaperPdf } from "../hooks/usePaperPdf";
import { reviewerWorkspaceQueryKeys } from "../hooks/useRunSnapshot";
import { paperState, placeSource, questionSubject,
  passageSubject, reviewEvidence, subjectQuestion, useReviewEvidence } from "./reviewEvidence";

vi.mock("../data/api", () => ({ fetchManifest: vi.fn(async () => Promise.reject(new Error("manifest refused"))) }));

const rect = { x: 0.1, y: 0.2, w: 0.3, h: 0.1 };
const source = (quote: string, overrides: Partial<ReviewSource> = {}): ReviewSource => ({
  quote,
  location: "sections/results.md",
  page: 7,
  resolution: "partial_quote",
  highlight: [{ page: 2, rects: [rect] }],
  pdf: "pdfs/p9.pdf",
  ...overrides,
});

const doc = {
  paper_id: "P9",
  evidence: {
    sources: [
      source("12 of 40 patients"),
      source("page only", { resolution: "page_only", highlight: [{ page: 4, rects: [] }] }),
      source("no page", { highlight: [] }),
      source("uncited"),
      source("supplement", { pdf: "pdfs/p9-supplement.pdf" }),
      source("no file", { pdf: undefined }),
    ],
  },
} as unknown as ReviewTasksDocument;

const detail = {
  questions: [
    {
      field: "n_events",
      value_text: "12",
      values: [
        { field: "n_events", value: 12, sources: [1, 0], rows: [0] },
        { field: "n_events", value: 12, sources: [0, 4], rows: [1] },
      ],
    },
    { field: "design", value_text: "cohort", values: [{ field: "design", value: "cohort", sources: [2, 5], rows: [0] }] },
    { field: "arm", value_text: "none", values: [{ field: "arm", value: null, sources: [], rows: [0] }] },
  ],
} as unknown as ReviewTaskDetail;

const file: PdfFile = { data: new Uint8Array(), sha256: "sha-main" };
const anchor: PdfAnchor = {
  "@context": "http://www.w3.org/ns/anno.jsonld",
  type: "Annotation",
  target: { source: { sha256: "sha-main" }, selector: [] },
};
const labels = { title: "A synthetic trial", cite: "Delta 2004" };

describe("reviewEvidence", () => {
  it("a Source per cited PDF, keyed by its path until its file arrives, then by the file's sha256; none for a source with no PDF", () => {
    const before = reviewEvidence(doc, detail, { files: {}, anchors: {}, ...labels });
    expect(before.sources).toEqual([
      { sha256: "pdfs/p9.pdf", title: "A synthetic trial", cite: "Delta 2004" },
      { sha256: "pdfs/p9-supplement.pdf", title: "A synthetic trial", cite: "Delta 2004" },
    ]);
    const after = reviewEvidence(doc, detail, { files: { "pdfs/p9.pdf": file }, anchors: {}, ...labels });
    expect(after.sources[0]).toEqual({ sha256: "sha-main", title: "A synthetic trial", cite: "Delta 2004", pdf: file });
    expect(after.places.find((p) => p.id === "src-0")?.source).toBe("sha-main");
    expect(after.places.find((p) => p.id === "src-4")?.source).toBe("pdfs/p9-supplement.pdf");
  });

  it("a Place per cited source, on its PDF page, with its quote and how it lands", () => {
    const { places } = reviewEvidence(doc, detail, {
      files: { "pdfs/p9.pdf": file },
      anchors: { 0: anchor },
      ...labels,
    });
    expect(places.map((p) => p.id)).toEqual(["src-1", "src-0", "src-4", "src-2", "src-5"]);
    expect(places.find((p) => p.id === "src-0")).toEqual({
      id: "src-0",
      source: "sha-main",
      page: 2,
      quote: "12 of 40 patients",
      anchor,
      resolution: "approximate",
    });
    // No anchor: the cited page, or nothing to find.
    expect(places.find((p) => p.id === "src-1")).toMatchObject({ page: 4, resolution: "page" });
    expect(places.find((p) => p.id === "src-4")).toMatchObject({ page: 2, resolution: "page" });
    expect(places.find((p) => p.id === "src-2")).toMatchObject({ page: undefined, resolution: "missing" });
    expect(places.find((p) => p.id === "src-2")?.anchor).toBeUndefined();
  });

  it("a Subject per question, linked to its places in the question's order", () => {
    const evidence = reviewEvidence(doc, detail, { files: {}, anchors: {}, ...labels });
    const questions = (id: string) => id.startsWith("q-");
    expect(evidence.subjects.filter((s) => questions(s.id))).toEqual([
      { id: "q-0", text: "12", label: "n_events" },
      { id: "q-1", text: "cohort", label: "design" },
      { id: "q-2", text: "No value in extraction", label: "arm" },
    ]);
    expect(evidence.links.filter((l) => questions(l.subject))).toEqual([
      { subject: "q-0", place: "src-1" },
      { subject: "q-0", place: "src-0" },
      { subject: "q-0", place: "src-4" },
      { subject: "q-1", place: "src-2" },
      { subject: "q-1", place: "src-5" },
    ]);
  });

  it("a Subject per cited source alone, for the passages a value's rules used", () => {
    const evidence = reviewEvidence(doc, detail, { files: {}, anchors: {}, ...labels });
    expect(evidence.links.filter((l) => !l.subject.startsWith("q-"))).toEqual(
      [1, 0, 4, 2, 5].map((i) => ({ subject: passageSubject(i), place: `src-${i}` })),
    );
    expect(evidence.subjects.find((s) => s.id === passageSubject(1))).toEqual({
      id: "passage-1",
      text: doc.evidence.sources[1].quote,
      label: "passage",
    });
  });

  it("subjects and places map back to their question and source", () => {
    expect(subjectQuestion(questionSubject(2))).toBe(2);
    expect(subjectQuestion(undefined)).toBeNull();
    expect(placeSource(doc, "src-4")).toBe(doc.evidence.sources[4]);
    expect(placeSource(doc, "src-9")).toBeNull();
    expect(placeSource(doc, undefined)).toBeNull();
  });
});

describe("paperState", () => {
  it("fails when the manifest fails, whatever the files say", () => {
    expect(paperState("error", false, ["missing"])).toBe("failed");
  });

  it("is missing only when every file is missing", () => {
    expect(paperState("ready", false, ["missing"])).toBe("missing");
    expect(paperState("ready", false, ["missing", "failed"])).toBe("failed");
    expect(paperState("pending", false, [])).toBe("loading");
  });
});

describe("useReviewEvidence", () => {
  it("reads the paper as failed when the manifest fails to load", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
    await queryClient.prefetchQuery({
      queryKey: reviewerWorkspaceQueryKeys.manifest("r1"),
      queryFn: () => fetchManifest(queryClient, "t1", "r1"),
    });
    const Probe = () => <p>{useReviewEvidence("t1", "r1", doc, detail, "Delta 2004").paper}</p>;

    const markup = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>
    );

    expect(markup).toBe("<p>failed</p>");
  });
});

describe("usePaperPdf", () => {
  const probe = (publicationFiles: () => Promise<unknown>) => {
    vi.spyOn(apiClient, "listPublicationFiles").mockImplementation(publicationFiles as never);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
    return queryClient;
  };
  const read = async (queryClient: QueryClient) => {
    await queryClient.prefetchQuery({ ...filesQuery("pub"), retry: false, staleTime: Infinity });
    const Probe = () => <p>{`[${usePaperPdf({ pdf: "", publication_id: "pub" }) ?? "pending"}]`}</p>;
    return renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>
    );
  };

  it("reads a file list that failed to load as failed, not as no PDF", async () => {
    expect(await read(probe(() => Promise.reject(new Error("refused"))))).toBe('<p>[failed]</p>');
  });

  it("reads an empty file list as none", async () => {
    expect(await read(probe(async () => []))).toBe('<p>[]</p>');
  });
});
