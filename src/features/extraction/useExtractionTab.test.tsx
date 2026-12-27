import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useExtractionTab } from "./useExtractionTab";

const results = vi.hoisted(() => ({ papers: [] as string[], enabled: [] as boolean[] }));
vi.mock("./runQueries", () => ({
  useResultsPapers: (_topicId: string, enabled = true) => {
    results.enabled.push(enabled);
    return { data: results.papers };
  },
}));

/** A `window` whose `localStorage` is read as `kept`, or throws on every touch when `kept` is `"blocked"`. */
const withStorage = (kept: string | "blocked" | null) =>
  vi.stubGlobal("window", {
    get localStorage() {
      if (kept === "blocked") throw new DOMException("denied", "SecurityError");
      return { getItem: () => kept };
    },
  });

const read = (kept: string | "blocked" | null, papers: string[] = [], pathname?: string) => {
  results.papers = papers;
  results.enabled = [];
  withStorage(kept);
  const Probe = () => <p>{useExtractionTab("t1", pathname)}</p>;
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Probe />
    </QueryClientProvider>
  );
};

afterEach(() => vi.unstubAllGlobals());

describe("the tab a link into Extraction opens", () => {
  it("is the tab kept for the topic", () => {
    expect(read("data")).toBe("<p>data</p>");
  });

  it("is Results while the selected run has results", () => {
    expect(read("results", ["p1"])).toBe("<p>results</p>");
  });

  it("is Review where Results is kept but the run has none", () => {
    expect(read("results")).toBe("<p>review</p>");
  });

  it("is the tab the path is under, over the kept one", () => {
    expect(read("data", [], "/topics/t1/topic-review/schema")).toBe("<p>schema</p>");
    expect(read("schema", [], "/topics/t1/topic-papers")).toBe("<p>schema</p>");
  });

  it("is Review when none is kept or storage cannot be touched", () => {
    expect(read(null)).toBe("<p>review</p>");
    expect(read("blocked")).toBe("<p>review</p>");
  });

  it("reads results only when the tab is Results", () => {
    read("data");
    expect(results.enabled).toEqual([false]);
    read("results", ["p1"]);
    expect(results.enabled).toEqual([true]);
    read("data", [], "/topics/t1/topic-review/results");
    expect(results.enabled).toEqual([true]);
  });
});
