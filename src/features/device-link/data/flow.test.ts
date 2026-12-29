import { ApiError, DeviceLink_State, type DeviceLink } from "@metacensus/library-api";
import { encodePublicKey, generateKeyPair, keyId } from "@metacensus/library-api/signing";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import { type RegisteredPasskey, registerPasskey } from "@/lib/passkey";
import { logInWithPasskey } from "@/lib/passkeyLogin";
import { signWith } from "@/lib/passkeySigner";
import queryClient from "@/lib/queryClient";
import { canSignQuery } from "@/hooks/keys";

import { approveDevice, openDeviceLink, proveDevice, signInWithNewKey } from "./flow";

vi.mock("@/lib/passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkey")>()),
  registerPasskey: vi.fn(),
}));
vi.mock("@/lib/passkeySigner", () => ({ passkeySigner: vi.fn(), signWith: vi.fn() }));
vi.mock("@/lib/passkeyLogin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkeyLogin")>()),
  logInWithPasskey: vi.fn(),
}));

const created: RegisteredPasskey = { credentialId: new Uint8Array([1, 2, 3]).buffer, publicKey: "new-public-key", userHandle: "dXNlcg" };
const assertion = { authenticatorData: "a", clientDataJson: "c", signature: "s" };
const sign = vi.fn();

const link = (over: Partial<DeviceLink> = {}): DeviceLink => ({
  id: "link:1",
  publicKey: "new-public-key",
  credentialId: "AQID",
  deviceLabel: "Chrome on macOS",
  code: "BCDFGHJK",
  state: DeviceLink_State.Pending,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  vi.mocked(registerPasskey).mockResolvedValue(created);
  sign.mockResolvedValue({ interpretation: {}, signature: { keyId: "new-key", time: "2026-01-01T00:00:00Z", assertion } });
  vi.mocked(signWith).mockReturnValue(sign);
});

describe("openDeviceLink", () => {
  it("creates a passkey on any authenticator, named for what it is for, and opens a link for its key", async () => {
    vi.spyOn(apiClient.unsigned, "createDeviceLink").mockResolvedValue(link());

    await openDeviceLink({}, "Chrome on macOS");

    expect(vi.mocked(registerPasskey).mock.calls[0]?.[1]).toBeUndefined();
    expect(vi.mocked(registerPasskey).mock.calls[0]?.[0].name).toBe("MetaCensus (Chrome on macOS)");
    expect(apiClient.unsigned.createDeviceLink).toHaveBeenCalledWith({
      publicKey: "new-public-key",
      credentialId: "AQID",
      deviceLabel: "Chrome on macOS",
    });
  });

  it("keeps the passkey for a retry after the link fails", async () => {
    vi.spyOn(apiClient.unsigned, "createDeviceLink").mockRejectedValueOnce(new ApiError("POST", "/device-link", 429, "")).mockResolvedValue(link());
    const pending = {};

    await expect(openDeviceLink(pending, "x")).rejects.toBeInstanceOf(ApiError);
    await openDeviceLink(pending, "x");

    expect(registerPasskey).toHaveBeenCalledOnce();
  });
});

describe("proveDevice", () => {
  const claimed = link({ state: DeviceLink_State.Claimed, claim: { userId: "user:1", userName: "Ada" } });

  it("signs the key record of the claimed account with the new key and posts the assertion and time", async () => {
    vi.spyOn(apiClient.unsigned, "createDeviceLinkPossession").mockResolvedValue({});

    await proveDevice(created, claimed);

    expect(signWith).toHaveBeenCalledWith(created);
    expect(sign).toHaveBeenCalledWith({ publicKey: "new-public-key", credentialId: "AQID", userId: "user:1" }, "metacensus.v1.Key");
    expect(apiClient.unsigned.createDeviceLinkPossession).toHaveBeenCalledWith({
      deviceLinkId: "link:1",
      assertion,
      time: "2026-01-01T00:00:00Z",
    });
  });

  it("refuses a link no account has claimed", async () => {
    await expect(proveDevice(created, link())).rejects.toThrow(/claimed/);
  });

  it("passes a link that is already proven and fails any other refusal", async () => {
    const post = vi.spyOn(apiClient.unsigned, "createDeviceLinkPossession");
    post.mockRejectedValueOnce(new ApiError("POST", "/device-link/link:1/possession", 409, ""));
    await expect(proveDevice(created, claimed)).resolves.toBeUndefined();

    post.mockRejectedValueOnce(new ApiError("POST", "/device-link/link:1/possession", 400, ""));
    await expect(proveDevice(created, claimed)).rejects.toBeInstanceOf(ApiError);
  });
});

describe("approveDevice", () => {
  let publicKey: CryptoKey;
  let encoded: string;

  beforeAll(async () => {
    ({ publicKey } = await generateKeyPair());
    encoded = await encodePublicKey(publicKey);
  });

  it("signs CreateKey for the link's key, copying its possession under the key's thumbprint", async () => {
    vi.spyOn(apiClient, "createKey").mockResolvedValue({} as never);
    const proven = link({
      publicKey: encoded,
      state: DeviceLink_State.Proven,
      claim: { userId: "user:1", userName: "Ada" },
      possession: { assertion, time: "2026-01-01T00:00:00Z" },
    });

    await approveDevice(proven);

    expect(apiClient.createKey).toHaveBeenCalledWith({
      content: { publicKey: encoded, credentialId: "AQID", userId: "user:1" },
      possession: { keyId: await keyId(publicKey), time: "2026-01-01T00:00:00Z", assertion },
    });
  });

  it("refuses a link that holds no possession", async () => {
    vi.spyOn(apiClient, "createKey");
    await expect(approveDevice(link({ claim: { userId: "user:1", userName: "Ada" } }))).rejects.toThrow(/not proved/);
    expect(apiClient.createKey).not.toHaveBeenCalled();
  });
});

describe("signInWithNewKey", () => {
  it("logs in with the link's passkey alone, as a device link, and leaves the session able to sign", async () => {
    await signInWithNewKey(new Uint8Array([1, 2, 3]), created);

    expect(logInWithPasskey).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), { linking: created.credentialId });
    expect(queryClient.getQueryData(canSignQuery.queryKey)).toBe(true);
  });
});
