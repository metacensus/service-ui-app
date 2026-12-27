import type { Result, ResultSummary, Run } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apiClient")>()),
  apiClient: { unsigned: {} },
}));

import { resultQuery, resultsQuery, runsQuery, vocabulariesQuery } from "@/features/extraction";
import { useStudyData } from "./useStudyData";

const run = { id: "r1", topicId: "t1", papers: [], frames: [] } as unknown as Run;
const summary = { id: "res1", paperId: "p1", schemaVersion: "s1", rows: 0 } as unknown as ResultSummary;
const result = { id: "res1", paperId: "p1", schemaVersion: "s1", evidence: [], rows: [] } as unknown as Result;

/** A cache that holds the run and its result, and its vocabularies only when `vocabularies` is true. */
function render(vocabularies: boolean) {
  const client = new QueryClient();
  client.setQueryData(runsQuery("t1").queryKey, [run]);
  client.setQueryData(resultsQuery("t1", "r1").queryKey, [summary]);
  client.setQueryData(resultQuery("t1", "r1", "res1").queryKey, result);
  if (vocabularies) client.setQueryData(vocabulariesQuery("t1", "r1").queryKey, []);
  let out: ReturnType<typeof useStudyData> | undefined;
  const Probe = () => {
    out = useStudyData("t1", "r1", ["p1"], "s1");
    return null;
  };
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>,
  );
  return out!;
}

describe("useStudyData", () => {
  it("offers no result while the run's vocabularies are pending", () => {
    const read = render(false);
    expect(read.termsPending).toBe(true);
    expect(read.results.size).toBe(0);
  });

  it("offers each paper's result once the vocabularies are read", () => {
    const read = render(true);
    expect(read.termsPending).toBe(false);
    expect([...read.results.keys()]).toEqual(["p1"]);
  });
});
