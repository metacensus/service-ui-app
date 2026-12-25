import { ApiError, RunPaper_Outcome, type Result, type ReviewSet, type Run } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const unsigned = vi.hoisted(() => ({
  listRuns: vi.fn(),
  listResults: vi.fn(),
  getResult: vi.fn(),
  listVocabularies: vi.fn(),
  listReviewSets: vi.fn(),
  listJudgments: vi.fn(),
}));
vi.mock("@/lib/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apiClient")>()),
  apiClient: { unsigned },
}));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf: () => ({ data: { id: "u1", name: "Test User" } }), useGetUserId: () => ({ userId: "u1" }) }));
vi.mock("./useMemberName", () => ({ useMemberName: () => (id: string) => id }));

import { judgmentsQuery, resultQuery, resultsQuery, reviewSetsQuery, runsQuery } from "@/features/extraction";
import { useApiSchemaSummary, useRunResults, vocabulariesQuery } from "../data/api-schema";
import { useReviewIndex, useReviewTasksDocument } from "./useReviewIndex";
import { useReviewState } from "./useReviewState";
import { runTerms } from "@metacensus/library-ui";

const terms = runTerms({ report: () => {} });

// A background read that fails while its data is held is not a failed read.

const run = {
  id: "r1",
  topicId: "t1",
  papers: [{ paperId: "p1", outcome: RunPaper_Outcome.Extracted }],
  frames: [{ version: "s1", sha256: "", entities: [] }],
} as unknown as Run;
const summary = { id: "res1", paperId: "p1", schemaVersion: "s1", rows: 1 };
const result = { id: "res1", paperId: "p1", evidence: [], rows: [] } as unknown as Result;
const sets = [{ id: "rs1", paperId: "p1", reviewItems: [] }] as unknown as ReviewSet[];
const refused = () => new ApiError("GET", "/x", 403, JSON.stringify({ error: "no", code: "forbidden" }));

/** An errored query stays errored on render, as it does once its retries are spent. */
const freshClient = () => new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });

let client: QueryClient;

function hold() {
  client = freshClient();
  client.setQueryData(runsQuery("t1").queryKey, [run]);
  client.setQueryData(resultsQuery("t1", "r1").queryKey, [summary]);
  client.setQueryData(resultQuery("t1", "r1", "res1").queryKey, result);
  client.setQueryData(vocabulariesQuery("t1", "r1").queryKey, []);
  client.setQueryData(reviewSetsQuery("t1", "r1").queryKey, sets);
}

/** Reads `options` again with the read refused, which leaves the query in error with what it held. */
async function failRead(options: { queryKey: readonly unknown[]; queryFn?: unknown }, method: keyof typeof unsigned) {
  unsigned[method].mockRejectedValue(refused());
  await client.fetchQuery({ ...(options as Parameters<QueryClient["fetchQuery"]>[0]), staleTime: 0, retry: false }).catch(() => undefined);
  expect(client.getQueryState(options.queryKey)?.status).toBe("error");
}

/** What a hook returns on the cache as it stands. */
function render<T>(hook: () => T): T {
  let out: T | undefined;
  const Probe = () => {
    out = hook();
    return null;
  };
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>
  );
  return out as T;
}

beforeEach(() => vi.resetAllMocks());

describe("the Schema page's reads", () => {
  it("keeps the run when reading the runs again fails", async () => {
    hold();
    await failRead(runsQuery("t1"), "listRuns");
    const read = render(() => useApiSchemaSummary("t1", "r1"));
    expect(read.isError).toBe(false);
    expect(read.summary).toBeDefined();
  });

  it("is an error where the runs were never read", async () => {
    client = freshClient();
    await failRead(runsQuery("t1"), "listRuns");
    expect(render(() => useApiSchemaSummary("t1", "r1")).isError).toBe(true);
  });

  it("keeps the papers when reading the list of results again fails", async () => {
    hold();
    await failRead(resultsQuery("t1", "r1"), "listResults");
    const read = render(() => useApiSchemaSummary("t1", "r1"));
    expect(read.isError).toBe(false);
    expect(read.total).toBe(1);
  });

  it("keeps a vocabulary when reading it again fails", async () => {
    hold();
    await failRead(vocabulariesQuery("t1", "r1"), "listVocabularies");
    expect(render(() => useApiSchemaSummary("t1", "r1")).vocabulariesFailed).toBe(false);
  });

  it("counts a paper read when reading it again fails, and failed only where it was never read", async () => {
    hold();
    await failRead(resultQuery("t1", "r1", "res1"), "getResult");
    expect(render(() => useApiSchemaSummary("t1", "r1"))).toMatchObject({ read: 1, failed: 0 });

    hold();
    client.removeQueries({ queryKey: resultQuery("t1", "r1", "res1").queryKey });
    await failRead(resultQuery("t1", "r1", "res1"), "getResult");
    expect(render(() => useApiSchemaSummary("t1", "r1"))).toMatchObject({ read: 0, failed: 1 });
  });

  it("does not call a run's results failed when one is read again and fails", async () => {
    hold();
    await failRead(resultQuery("t1", "r1", "res1"), "getResult");
    const read = render(() => useRunResults("t1", "r1", true));
    expect(read.failed).toBe(false);
    expect(read.results).toEqual([result]);
  });
});

describe("the review index's reads", () => {
  it("is built, and not failed, when a paper's result is read again and fails", async () => {
    hold();
    await failRead(resultQuery("t1", "r1", "res1"), "getResult");
    const read = render(() => useReviewIndex("t1", "r1", terms));
    expect(read.query.isError).toBe(false);
    expect(read.index).not.toBeNull();
  });

  it("is failed where a result was never read", async () => {
    hold();
    client.removeQueries({ queryKey: resultQuery("t1", "r1", "res1").queryKey });
    await failRead(resultQuery("t1", "r1", "res1"), "getResult");
    expect(render(() => useReviewIndex("t1", "r1", terms)).query.isError).toBe(true);
  });

  it("is not failed when the review sets or the result list are read again and fail", async () => {
    hold();
    await failRead(reviewSetsQuery("t1", "r1"), "listReviewSets");
    await failRead(resultsQuery("t1", "r1"), "listResults");
    const read = render(() => useReviewIndex("t1", "r1", terms));
    expect(read.query.isError).toBe(false);
    expect(read.index).not.toBeNull();
  });

  it("keeps one paper's tasks when its result, its sets or the result list are read again and fail", async () => {
    hold();
    await failRead(resultQuery("t1", "r1", "res1"), "getResult");
    await failRead(reviewSetsQuery("t1", "r1"), "listReviewSets");
    await failRead(resultsQuery("t1", "r1"), "listResults");
    const read = render(() => useReviewTasksDocument("t1", "r1", "p1", terms));
    expect(read.isError).toBe(false);
    expect(read.data).toBeDefined();
  });
});

describe("a task's judgments", () => {
  it("is not failed, nor read-only, when they are read again and fail", async () => {
    hold();
    client.setQueryData(judgmentsQuery("t1", "r1").queryKey, []);
    await failRead(judgmentsQuery("t1", "r1"), "listJudgments");
    const read = render(() => useReviewState("t1", "r1"));
    expect(read.judgmentsStatus.isError).toBe(false);
    expect(read.readOnly).toBeNull();
  });

  it("is failed where they were never read", async () => {
    hold();
    await failRead(judgmentsQuery("t1", "r1"), "listJudgments");
    expect(render(() => useReviewState("t1", "r1")).judgmentsStatus.isError).toBe(true);
  });
});
