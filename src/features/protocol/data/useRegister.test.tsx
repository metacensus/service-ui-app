// @vitest-environment jsdom
import type { Protocol } from "@metacensus/library-api";
import { leaf } from "@metacensus/library-api/signing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  unsigned: { getProtocol: vi.fn() },
  createProtocolRegistration: vi.fn(),
}));
vi.mock("@/lib/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apiClient")>()),
  apiClient: api,
}));

import { protocolQuery } from "./queries";
import { ProtocolChanged, useRegister } from "./registrations";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const draft = (recorded: string): Protocol => ({ id: "prtc:1", recorded, topicId: "t1", sections: [] });
const fingerprint = (protocol: Protocol) => leaf(protocol as unknown as Record<string, unknown>);

const mounted: { root: Root; client: QueryClient }[] = [];

/** Mounts `useRegister` and returns its mutation as it settles. */
async function register(client: QueryClient, shown: string) {
  let mutation!: ReturnType<typeof useRegister>;
  const Probe = () => {
    mutation = useRegister("t1");
    return null;
  };
  const wrapper = (children: ReactNode) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const root = createRoot(document.createElement("div"));
  mounted.push({ root, client });
  await act(async () => root.render(wrapper(<Probe />)));
  let error: unknown;
  await act(async () => {
    error = await mutation.mutateAsync({ shown }).then(() => undefined, (e: unknown) => e);
  });
  return error;
}

/** Unmounts every root a test rendered and drops its queries, so no render or mutation outlives the test. */
afterEach(async () => {
  for (const { root, client } of mounted.splice(0)) {
    await act(async () => root.unmount());
    await client.cancelQueries();
    client.clear();
  }
});

describe("Register", () => {
  beforeEach(() => {
    api.unsigned.getProtocol.mockReset();
    api.createProtocolRegistration.mockReset();
  });

  it("signs the fingerprint of the protocol it read again", async () => {
    const current = draft("2026-01-01T00:00:00Z");
    const sha = await fingerprint(current);
    api.unsigned.getProtocol.mockResolvedValue(current);
    api.createProtocolRegistration.mockResolvedValue({});

    expect(await register(new QueryClient(), sha)).toBeUndefined();

    expect(api.createProtocolRegistration).toHaveBeenCalledWith({
      topicId: "t1",
      protocolId: "prtc:1",
      content: { topicId: "t1", protocolId: "prtc:1", protocolSha256: sha },
    });
  });

  it("stops without a write when the draft changed, and shows the newer draft", async () => {
    const shown = await fingerprint(draft("2026-01-01T00:00:00Z"));
    const newer = draft("2026-01-02T00:00:00Z");
    api.unsigned.getProtocol.mockResolvedValue(newer);
    const client = new QueryClient();

    expect(await register(client, shown)).toBeInstanceOf(ProtocolChanged);

    expect(api.createProtocolRegistration).not.toHaveBeenCalled();
    expect(client.getQueryData(protocolQuery("t1").queryKey)).toEqual(newer);
  });
});
