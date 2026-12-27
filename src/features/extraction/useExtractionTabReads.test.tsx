// @vitest-environment jsdom
import { apiClient } from "@/lib/apiClient";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runsQuery } from "./runQueries";
import { useExtractionTab } from "./useExtractionTab";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useLocation: ({ select }: { select: (l: { searchStr: string }) => unknown }) => select({ searchStr: "" }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const run = { id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-r1", papers: [], frames: [], seal: {} };

/** Mounts the hook for a topic whose runs are already cached, and returns the results requests made. */
const render = async (kept: string) => {
  const listResults = vi.spyOn(apiClient.unsigned, "listResults").mockResolvedValue({ items: [] } as never);
  localStorage.setItem("metacensus:extraction-tab:t1", kept);
  const client = new QueryClient();
  client.setQueryData(runsQuery("t1").queryKey, [run as never]);
  const Probe = () => <p>{useExtractionTab("t1")}</p>;
  await act(async () =>
    createRoot(document.createElement("div")).render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>
    )
  );
  return listResults;
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("what the tab reads from the API", () => {
  it("requests no results while the tab is not Results, even with the runs cached", async () => {
    expect(await render("data")).not.toHaveBeenCalled();
  });

  it("requests the selected run's results while the tab is Results", async () => {
    expect(await render("results")).toHaveBeenCalled();
  });
});
