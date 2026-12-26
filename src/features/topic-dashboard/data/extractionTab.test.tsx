import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useExtractionTab } from "./reads";

const results = vi.hoisted(() => ({ papers: [] as string[] }));
vi.mock("@/features/extraction", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useResultsPapers: () => ({ data: results.papers }),
}));

const read = (kept: string | (() => never) | null, papers: string[] = []) => {
  results.papers = papers;
  vi.stubGlobal("localStorage", {
    getItem: () => (typeof kept === "function" ? kept() : kept),
  });
  const Probe = () => <p>{useExtractionTab("t1")}</p>;
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Probe />
    </QueryClientProvider>
  );
};

afterEach(() => vi.unstubAllGlobals());

describe("the tab the dashboard opens Extraction on", () => {
  it("is the tab kept for the topic", () => {
    expect(read("data")).toBe("<p>data</p>");
  });

  it("is Results while the selected run has results", () => {
    expect(read("results", ["p1"])).toBe("<p>results</p>");
  });

  it("is Review where Results is kept but the run has none", () => {
    expect(read("results")).toBe("<p>review</p>");
  });

  it("is Review when none is kept or storage cannot be read", () => {
    expect(read(null)).toBe("<p>review</p>");
    expect(
      read(() => {
        throw new Error("blocked");
      })
    ).toBe("<p>review</p>");
  });
});
