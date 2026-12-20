import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { filesQuery } from "@/features/paper";
import { apiClient } from "@/lib/apiClient";
import { usePaperPdf } from "./usePaperPdf";

/** What the hook reads for a paper held by a publication whose file list is served by `list`, once the list has settled. */
async function read(list: () => Promise<unknown>) {
  vi.spyOn(apiClient.unsigned, "listPublicationFiles").mockImplementation(list as never);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
  await queryClient.prefetchQuery({ ...filesQuery("pub"), retry: false, staleTime: Infinity });
  const Probe = () => <p>{JSON.stringify(usePaperPdf({ pdf: "", publication_id: "pub" }))}</p>;
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <Probe />
    </QueryClientProvider>
  );
}

describe("usePaperPdf", () => {
  it("reads a file list that failed to load as failed, not as no PDF", async () => {
    expect(await read(() => Promise.reject(new Error("refused")))).toBe("<p>&quot;failed&quot;</p>");
  });

  it("reads an empty file list as missing", async () => {
    expect(await read(async () => [])).toBe("<p>&quot;missing&quot;</p>");
  });
});
