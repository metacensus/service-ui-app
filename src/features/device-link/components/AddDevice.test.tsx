// @vitest-environment jsdom
import { DeviceLink_State, type DeviceLink } from "@metacensus/library-api";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Passkey, PasskeyError, passkeyReasons } from "@/lib/passkey";
import queryClient from "@/lib/queryClient";
import { openDeviceLink, signInWithNewKey } from "../data/flow";
import AddDevice from "./AddDevice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const approved: DeviceLink = {
  id: "link:1",
  publicKey: "k",
  credentialId: "AQID",
  deviceLabel: "Chrome on macOS",
  code: "BCDFGHJK",
  state: DeviceLink_State.Approved,
};
const created: Passkey = { credentialId: new Uint8Array([1, 2, 3]).buffer, publicKey: "k" };

vi.mock("../data/flow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../data/flow")>()),
  openDeviceLink: vi.fn(),
  signInWithNewKey: vi.fn(),
}));
vi.mock("../data/queries", async (importOriginal) => {
  const original = await importOriginal<typeof import("../data/queries")>();
  return { ...original, deviceLinkQuery: (id: string) => ({ ...original.deviceLinkQuery(id), queryFn: async () => approved }) };
});
vi.mock("@/lib/queries", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/queries")>();
  return {
    ...original,
    fresh: (challenge: unknown) => challenge !== undefined,
    loginChallengeQuery: { ...original.loginChallengeQuery, queryFn: async () => ({ bytes: new Uint8Array(32), expires: Date.now() + 300_000 }) },
  };
});
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => vi.fn(),
}));

let root: Root | undefined;
let host: HTMLElement | undefined;

beforeEach(() => {
  // jsdom has no Web Animations, which the library's button reads as it settles.
  Element.prototype.getAnimations = () => [];
  queryClient.clear();
  vi.mocked(openDeviceLink).mockImplementation(async (pending) => {
    pending.current = created;
    return approved;
  });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
});

/** Creates the link, which reads as approved, so the page signs in without a press, and settles. */
const approvedSignIn = async (refusal: PasskeyError) => {
  vi.mocked(signInWithNewKey).mockRejectedValue(refusal);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<AddDevice />));
  const create = [...host.querySelectorAll("button")].find((b) => b.textContent === "Create a passkey for this device")!;
  await act(async () => create.click());
  await vi.waitFor(() => expect(signInWithNewKey).toHaveBeenCalled());
  await act(async () => {});
  return host.textContent ?? "";
};

describe("the automatic sign-in once the device is approved", () => {
  it("says the passkey joined no account when the API refuses it as unknown_key", async () => {
    const said = await approvedSignIn(new PasskeyError("unlinked"));

    expect(said).toContain("This device's passkey joined no account. Start again.");
    expect(said).not.toContain("Approved. Sign in to finish.");
  });

  it("waits for the press when the browser refuses the prompt", async () => {
    const said = await approvedSignIn(new PasskeyError("cancelled"));

    expect(said).toContain("Approved. Sign in to finish.");
    expect(said).not.toContain(passkeyReasons.cancelled);
  });
});
