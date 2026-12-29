import type { AnalysisSelection, Run } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { runResultsQuery } from "./queries";

vi.mock("@/lib/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apiClient")>()),
  apiClient: { unsigned: {} },
}));

import { runsQuery, vocabulariesQuery } from "@/features/extraction";
import { useRunData } from "./useRunData";

const run = { id: "r1", topicId: "t1", papers: [], frames: [{ version: "s1", sha256: "", entities: [] }] } as unknown as Run;
const selection = { runId: "r1", schemaVersion: "s1" } as unknown as AnalysisSelection;

/** A cache that holds the run and its rows read, and its vocabularies only when `vocabularies` is true. */
function render(vocabularies: boolean) {
  const client = new QueryClient();
  client.setQueryData(runsQuery("t1").queryKey, [run]);
  client.setQueryData(runResultsQuery(client, "t1", "r1", "s1").queryKey, { vocabularies: [], results: [] });
  if (vocabularies) client.setQueryData(vocabulariesQuery("t1", "r1").queryKey, []);
  let out: ReturnType<typeof useRunData> | undefined;
  const Probe = () => {
    out = useRunData("t1", selection);
    return null;
  };
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>,
  );
  return out!;
}

describe("useRunData", () => {
  it("derives no data while the run's vocabularies are pending", () => {
    expect(render(false).data).toBeUndefined();
  });

  it("derives the run's data once the vocabularies are read", () => {
    expect(render(true).data).toBeDefined();
  });
});
