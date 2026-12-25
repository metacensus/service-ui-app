import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useResultsIndex, useRunParam, useSortParam } = vi.hoisted(() => ({
  useResultsIndex: vi.fn(),
  useRunParam: vi.fn(),
  useSortParam: vi.fn(),
}));
vi.mock("./runQueries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./runQueries")>()),
  useResultsIndex,
  useRunParam,
  useSortParam,
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: ({ select }: { select: (l: { pathname: string; searchStr: string }) => unknown }) => select({ pathname: "/topics/t1/topic-review/results", searchStr: "" }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());
vi.mock("@/features/papers", () => ({
  papersQuery: () => ({}),
  PaperLink: ({ paperId, href }: { paperId: string; href: string }) => <a href={href}>{`Name of ${paperId}`}</a>,
}));

import { ResultsIndex, ResultsPager } from "./ResultsIndex";

const entries = [
  { paperId: "p1", name: "2021 Trial" },
  { paperId: "p2", name: "2022 Cohort" },
  { paperId: "p3", name: "2023 Review" },
];
const read = (data: unknown, extra = {}) =>
  useResultsIndex.mockReturnValue({ data, error: null, isPending: false, refetch: vi.fn(), ...extra });

describe("ResultsIndex", () => {
  beforeEach(() => vi.resetAllMocks());

  it("links each paper by its name to its results, keeping the chosen run", () => {
    read(entries);
    useRunParam.mockReturnValue("r2");
    const html = renderToStaticMarkup(<ResultsIndex topicId="t1" />);
    expect(html).toContain('href="/topics/t1/topic-review/results/p2?run=r2"');
    expect(html).toContain("Name of p2");
  });

  it("lets the Paper header sort, unsorted by default", () => {
    read(entries);
    useRunParam.mockReturnValue(undefined);
    const html = renderToStaticMarkup(<ResultsIndex topicId="t1" />);
    expect(html).toContain('aria-sort="none"');
  });

  it("keeps the chosen order in each paper's link", () => {
    read(entries);
    useSortParam.mockReturnValue("descending");
    const html = renderToStaticMarkup(<ResultsIndex topicId="t1" />);
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain('href="/topics/t1/topic-review/results/p2?sort=descending"');
  });

  it("says the run holds no results", () => {
    read([]);
    expect(renderToStaticMarkup(<ResultsIndex topicId="t1" />)).toContain("No results yet");
  });

  it("offers a retry when the reads fail", () => {
    read(undefined, { error: new Error("down") });
    expect(renderToStaticMarkup(<ResultsIndex topicId="t1" />)).toContain("could not be loaded");
  });
});

describe("ResultsPager", () => {
  beforeEach(() => vi.resetAllMocks());

  it("links the previous and next paper in the index's order", () => {
    read(entries);
    const html = renderToStaticMarkup(<ResultsPager topicId="t1" paperId="p2" />);
    expect(html).toContain('href="/topics/t1/topic-review/results/p1"');
    expect(html).toContain("Previous: 2021 Trial");
    expect(html).toContain('href="/topics/t1/topic-review/results/p3"');
    expect(html).toContain("Next: 2023 Review");
  });

  it("steps in the order the member chose, and carries it", () => {
    read(entries);
    useSortParam.mockReturnValue("descending");
    const html = renderToStaticMarkup(<ResultsPager topicId="t1" paperId="p2" />);
    expect(html).toContain("Previous: 2023 Review");
    expect(html).toContain('href="/topics/t1/topic-review/results/p3?sort=descending"');
    expect(html).toContain("Next: 2021 Trial");
  });

  it("offers no previous link on the first paper, and nothing for a paper the index does not hold", () => {
    read(entries);
    expect(renderToStaticMarkup(<ResultsPager topicId="t1" paperId="p1" />)).not.toContain("Previous");
    expect(renderToStaticMarkup(<ResultsPager topicId="t1" paperId="elsewhere" />)).toBe("");
  });
});
