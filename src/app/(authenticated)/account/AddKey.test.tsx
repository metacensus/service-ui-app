import { ApiError } from "@metacensus/library-api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import { type RegisteredPasskey, PasskeyError, registerPasskey } from "@/lib/passkey";
import { signalAcceptedCredentials } from "@/lib/passkeyLogin";
import { signWith } from "@/lib/passkeySigner";
import queryClient from "@/lib/queryClient";
import { gateKeys, keysQuery } from "@/lib/keys";
import { ENROL_SIGNATURES, enrolKey, enrolNotice } from "./AddKey";

vi.mock("@/lib/passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkey")>()),
  registerPasskey: vi.fn(),
}));
vi.mock("@/lib/passkeySigner", () => ({ passkeySigner: vi.fn(), signWith: vi.fn() }));
vi.mock("@/lib/passkeyLogin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkeyLogin")>()),
  signalAcceptedCredentials: vi.fn(),
}));

const self = { id: "user:1", name: "Ada", email: "ada@example.com", country: "GB" };
const account = { items: [{ credentialId: "AQID", keyId: "k" }], userHandle: "YWNjb3VudA" };
const created: RegisteredPasskey = { credentialId: new Uint8Array([1, 2, 3]).buffer, publicKey: "new-public-key", otherDevice: true, userHandle: "dXNlcg" };
const possession = { keyId: "new-key", time: "2026-01-01T00:00:00Z" };
const sign = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  vi.mocked(registerPasskey).mockResolvedValue(created);
  sign.mockResolvedValue({ interpretation: {}, signature: possession });
  vi.mocked(signWith).mockReturnValue(sign);
});

const keys = (items: number) => Array.from({ length: items }, (_, i) => ({ id: `key:${i}` }));
const listing = (items: number) => vi.spyOn(apiClient, "listKeys").mockResolvedValue(keys(items) as never);

describe("enrolKey", () => {
  const stages: string[] = [];
  beforeEach(() => {
    stages.length = 0;
    vi.spyOn(apiClient, "createKey").mockResolvedValue({} as never);
  });

  it("creates the key on another device, has it sign possession, and has this device sign CreateKey", async () => {
    const list = listing(0);
    await gateKeys("/topics").catch(() => {});
    vi.mocked(apiClient.createKey).mockImplementation(async () => {
      list.mockResolvedValue(keys(1) as never);
      return {} as never;
    });

    await enrolKey({}, self, account, (stage: string) => stages.push(stage));

    expect(registerPasskey).toHaveBeenCalledWith({ name: "Ada", email: "ada@example.com" }, "cross-platform", account);
    const content = { publicKey: "new-public-key", credentialId: "AQID", userId: "user:1" };
    expect(signWith).toHaveBeenCalledWith(created);
    expect(sign).toHaveBeenCalledWith(content, "metacensus.v1.Key");
    expect(apiClient.createKey).toHaveBeenCalledWith({ content, possession });
    expect(stages).toEqual(["create", "possession", "confirm"]);
    // The possession and CreateKey are the two signatures; creating the passkey signs nothing.
    expect(sign).toHaveBeenCalledTimes(1);
    expect(apiClient.createKey).toHaveBeenCalledTimes(1);
    expect(sign.mock.calls.length + vi.mocked(apiClient.createKey).mock.calls.length).toBe(ENROL_SIGNATURES);
    await expect(gateKeys("/topics")).resolves.toBeUndefined();
    expect(signalAcceptedCredentials).toHaveBeenCalledOnce();
    expect(vi.mocked(apiClient.createKey).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(signalAcceptedCredentials).mock.invocationCallOrder[0]
    );
  });

  it("continues when CreateKey is refused or its answer lost but ListKeys then lists a key", async () => {
    const list = listing(0);
    await queryClient.ensureQueryData(keysQuery);
    vi.mocked(apiClient.createKey).mockImplementation(async () => {
      list.mockResolvedValue(keys(1) as never);
      throw new ApiError("POST", "/self/key", 500, "lost");
    });

    await expect(enrolKey({}, self, account, () => {})).resolves.toBeUndefined();
    await expect(gateKeys("/topics")).resolves.toBeUndefined();
    expect(signalAcceptedCredentials).toHaveBeenCalledOnce();
  });

  it("throws the refusal when ListKeys still lists no key", async () => {
    listing(0);
    const refused = new ApiError("POST", "/self/key", 409, "no");
    vi.mocked(apiClient.createKey).mockRejectedValue(refused);

    await expect(enrolKey({}, self, account, () => {})).rejects.toBe(refused);
    expect(signalAcceptedCredentials).not.toHaveBeenCalled();
  });

  it("keeps the new passkey for a retry after a prompt fails, and never stores it", async () => {
    const cancelled = new PasskeyError("cancelled");
    sign.mockRejectedValueOnce(cancelled);
    const pending = {};

    await expect(enrolKey(pending, self, account, () => {})).rejects.toBe(cancelled);
    expect(signalAcceptedCredentials).not.toHaveBeenCalled();
    await enrolKey(pending, self, account, () => {});

    expect(registerPasskey).toHaveBeenCalledOnce();
    expect(apiClient.createKey).toHaveBeenCalledOnce();
  });
});

describe("enrolNotice", () => {
  it("names the reason a passkey prompt failed and the device it was asking", () => {
    expect(enrolNotice(new PasskeyError("cancelled"), "possession")).toContain("didn't finish");
    expect(enrolNotice(new PasskeyError("cancelled"), "possession")).toContain("phone or security key");
    expect(enrolNotice(new PasskeyError("failed"), "confirm")).toContain("this device");
    expect(enrolNotice(new PasskeyError("failed"), "confirm", true)).toContain("device holding your account's key");
  });

  it("says the account could not take the key when the API refuses it", () => {
    expect(enrolNotice(new Error("nope"), "confirm")).toContain("couldn't add");
  });
});
