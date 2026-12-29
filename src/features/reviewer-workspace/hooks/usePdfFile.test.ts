import { apiPrefix } from "@metacensus/library-api";
import { QueryClient, QueryObserver, type QueryObserverResult } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/apiClient", async (original) => ({
  ...(await original<typeof import("@/lib/apiClient")>()),
  sessionHeaders: async () => ({}),
}));

import type { PdfFile } from "../data/pdfFile";
import { pdfFileState } from "./usePdfFile";
import { pdfFileQuery } from "../queries";

const url = `${apiPrefix}/publication/p/file/f`;
const client = () => new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
const served = () => new Response("%PDF-1.4\n", { headers: { "content-type": "application/pdf" } });

/** The state the hook reads once the query at `url` has settled, over a file route answering `response`. */
async function settled(response: () => Response, queryClient = client()) {
  const fetchMock = vi.fn(async () => response());
  vi.stubGlobal("fetch", fetchMock);
  const result = await new QueryObserver(queryClient, pdfFileQuery(url)).refetch();
  return { state: pdfFileState(result), fetchMock, queryClient };
}

afterEach(() => vi.unstubAllGlobals());

describe("pdfFileState", () => {
  it("reads a 404 as missing", async () => {
    expect((await settled(() => new Response("", { status: 404 }))).state).toBe("missing");
  });

  it.each([403, 500])("reads a %i as failed, and reads again on a later mount", async (status) => {
    const { state, queryClient } = await settled(() => new Response("", { status }));
    expect(state).toBe("failed");

    vi.stubGlobal("fetch", vi.fn(async () => served()));
    const mounted = new QueryObserver(queryClient, pdfFileQuery(url));
    const result = await new Promise<QueryObserverResult<PdfFile | null>>((resolve) => {
      const stop = mounted.subscribe((r) => {
        if (!r.isFetching && !r.isPending) {
          stop();
          resolve(r);
        }
      });
    });
    expect(pdfFileState(result)).toMatchObject({ data: expect.any(Uint8Array) });
  });

  it("reads an unserved file store as failed, without retrying", async () => {
    const { state, fetchMock } = await settled(
      () => new Response(JSON.stringify({ error: "", code: "unavailable" }), { status: 503 })
    );
    expect(state).toBe("failed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads a file once for every page that asks", async () => {
    const { fetchMock, queryClient } = await settled(served);
    await queryClient.prefetchQuery(pdfFileQuery(url));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
