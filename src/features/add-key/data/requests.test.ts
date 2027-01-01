import { createHash, generateKeyPairSync } from "node:crypto";
import { ApiError, KeyRequest_State } from "@metacensus/library-api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { canSignQuery } from "@/hooks/keys";
import { apiClient } from "@/lib/apiClient";
import { credentialsQuery, keysQuery } from "@/lib/keys";
import { PasskeyError, type RegisteredPasskey, registerPasskey, storePasskey } from "@/lib/passkey";
import { signalAcceptedCredentials } from "@/lib/passkeyLogin";
import { signWith } from "@/lib/passkeySigner";
import queryClient from "@/lib/queryClient";
import { addHere, approveRequest, type Enrolment, makeHere, makeKey, mintSecret, postRequest, signPossession, takeSession } from "./requests";

vi.mock("@/lib/passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkey")>()),
  registerPasskey: vi.fn(),
  storePasskey: vi.fn(),
}));
vi.mock("@/lib/passkeySigner", () => ({ passkeySigner: vi.fn(), signWith: vi.fn() }));
vi.mock("@/lib/passkeyLogin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkeyLogin")>()),
  signalAcceptedCredentials: vi.fn(),
}));

const self = { id: "u1", name: "Ada", email: "ada@example.com" };
const account = { items: [{ credentialId: "AQID", keyId: "k" }], userHandle: "YWNjb3VudA" };
const created: RegisteredPasskey = { credentialId: new Uint8Array([1, 2, 3]).buffer, publicKey: "new-public-key", userHandle: "dXNlcg" };
const assertion = { authenticatorData: "AQID", clientDataJson: "AQID", signature: "AQID" };
const signature = { keyId: "new-key", time: "2026-12-31T12:00:00Z", assertion };
const sign = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  vi.mocked(registerPasskey).mockResolvedValue(created);
  sign.mockResolvedValue({ interpretation: {}, signature });
  vi.mocked(signWith).mockReturnValue(sign);
});

const keys = (items: number) => Array.from({ length: items }, (_, i) => ({ id: `key:${i}` }));
const listing = (items: number) => vi.spyOn(apiClient, "listKeys").mockResolvedValue(keys(items) as never);

describe("the device being added", () => {
  const link = { id: "r".repeat(43), userId: "u1", userHandle: "YWNjb3VudA", credentialIds: ["AQID", "BAUG"] };
  const key = { credentialId: "AQID", publicKey: "new-public-key" };

  it("makes its key under the account's name, masked email and handle, but on an authenticator holding none of the link's passkeys", async () => {
    await expect(makeKey({ name: "Jane Smith", email: "j…@example.org" }, link)).resolves.toEqual(key);
    expect(registerPasskey).toHaveBeenCalledWith({ name: "Jane Smith", email: "j…@example.org" }, undefined, {
      userHandle: "YWNjb3VudA",
      items: [{ credentialId: "AQID" }, { credentialId: "BAUG" }],
    });
  });

  it("signs its possession over the key record, and posts it with the SHA-256 of the secret it keeps", async () => {
    const post = vi.spyOn(apiClient.unsigned, "createKeyRequest").mockResolvedValue({ expires: "2026-12-31T12:10:00Z" } as never);

    const possession = await signPossession(link, key);
    const secret = mintSecret();
    const expires = await postRequest(link, key, possession, secret);

    const content = { publicKey: "new-public-key", credentialId: "AQID", userId: "u1" };
    expect(sign).toHaveBeenCalledWith(content, "metacensus.v1.Key");
    expect(new Uint8Array(vi.mocked(signWith).mock.calls[0][0].credentialId)).toEqual(new Uint8Array([1, 2, 3]));
    expect(possession).toEqual({ assertion, time: signature.time });
    expect(post.mock.calls[0][0]).toEqual({
      keyRequestId: link.id,
      ...content,
      possession,
      sessionVerifier: createHash("sha256").update(Buffer.from(secret, "base64url")).digest("base64url"),
    });
    expect(Buffer.from(secret, "base64url")).toHaveLength(32);
    expect(expires).toBe("2026-12-31T12:10:00Z");
  });

  it("posts the same verifier again for the same secret", async () => {
    const post = vi.spyOn(apiClient.unsigned, "createKeyRequest").mockResolvedValue({} as never);
    const possession = await signPossession(link, key);
    const secret = mintSecret();
    await postRequest(link, key, possession, secret);
    await postRequest(link, key, possession, secret);
    expect(post.mock.calls[1][0].sessionVerifier).toBe(post.mock.calls[0][0].sessionVerifier);
    expect(mintSecret()).not.toBe(secret);
  });

  it("takes the session with its secret, keeps the key as this device's, can sign, and then signals the account's passkeys", async () => {
    const take = vi.spyOn(apiClient, "createKeyRequestSession").mockResolvedValue({ token: "t", expiresIn: 900, refreshToken: "" } as never);

    await takeSession(link.id, key, "c2VjcmV0");

    expect(take).toHaveBeenCalledWith({ keyRequestId: link.id, sessionSecret: "c2VjcmV0" });
    expect(vi.mocked(storePasskey).mock.calls[0][0]).toMatchObject({ publicKey: "new-public-key" });
    expect(queryClient.getQueryData(canSignQuery.queryKey)).toBe(true);
    expect(signalAcceptedCredentials).toHaveBeenCalledOnce();
    expect(vi.mocked(signalAcceptedCredentials).mock.invocationCallOrder[0]).toBeGreaterThan(take.mock.invocationCallOrder[0]);
  });

  it("signals nothing when the session is refused", async () => {
    vi.spyOn(apiClient, "createKeyRequestSession").mockRejectedValue(new ApiError("POST", "/key-request/session", 409, "taken"));
    await expect(takeSession(link.id, key, "c2VjcmV0")).rejects.toThrow();
    expect(signalAcceptedCredentials).not.toHaveBeenCalled();
  });
});

describe("approveRequest", () => {
  it("signs CreateKey for the request's key, with the possession it posted and its key's thumbprint", async () => {
    const spki = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey.export({ type: "spki", format: "der" });
    const create = vi.spyOn(apiClient, "createKey").mockResolvedValue({} as never);
    listing(1);
    const request = {
      id: "r",
      userId: "u1",
      publicKey: spki.toString("base64url"),
      credentialId: "AQID",
      possession: { assertion, time: signature.time },
      userAgent: "",
      network: "",
      callerNetwork: "",
      state: KeyRequest_State.Pending,
    };

    await approveRequest(request);

    expect(create).toHaveBeenCalledWith({
      content: { publicKey: request.publicKey, credentialId: "AQID", userId: "u1" },
      possession: { keyId: createHash("sha256").update(spki).digest("base64url"), time: signature.time, assertion },
    });
  });

  it("reads the live keys again before the list, so the new key never reads as removed", async () => {
    vi.spyOn(apiClient, "createKey").mockResolvedValue({} as never);
    const read: string[] = [];
    vi.spyOn(apiClient.unsigned, "listCredentials").mockImplementation(async () => (read.push("credentials"), account) as never);
    vi.spyOn(apiClient, "listKeys").mockImplementation(async () => (read.push("keys"), keys(1)) as never);
    await queryClient.fetchQuery(credentialsQuery);
    await queryClient.fetchQuery(keysQuery);
    read.length = 0;
    const spki = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey.export({ type: "spki", format: "der" });

    await approveRequest({ publicKey: spki.toString("base64url"), credentialId: "AQID", userId: "u1", possession: { assertion, time: signature.time } } as never);

    expect(read[0]).toBe("credentials");
    expect(read).toContain("keys");
  });
});

describe("the here way", () => {
  const steps = () => ({ made: vi.fn(), prompted: vi.fn() });

  it("makes the key on another authenticator under the account's handle, signs its possession, then this session adds it", async () => {
    const list = listing(0);
    await queryClient.fetchQuery(keysQuery);
    vi.spyOn(apiClient, "createKey").mockImplementation(async () => {
      list.mockResolvedValue(keys(1) as never);
      return {} as never;
    });
    const held: Enrolment = {};
    const on = steps();

    await makeHere(held, self, account, on);
    expect(apiClient.createKey).not.toHaveBeenCalled();
    await addHere(held);

    expect(registerPasskey).toHaveBeenCalledWith({ name: "Ada", email: "ada@example.com" }, "cross-platform", account);
    const content = { publicKey: "new-public-key", credentialId: "AQID", userId: "u1" };
    expect(sign).toHaveBeenCalledWith(content, "metacensus.v1.Key");
    expect(apiClient.createKey).toHaveBeenCalledWith({ content, possession: signature });
    expect(on.made).toHaveBeenCalledWith("AQID");
    expect(on.prompted).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(keysQuery.queryKey)).toHaveLength(1);
    expect(signalAcceptedCredentials).toHaveBeenCalledOnce();
  });

  it("asks again only for what a failed press left undone", async () => {
    const cancelled = new PasskeyError("cancelled");
    sign.mockRejectedValueOnce(cancelled);
    const held: Enrolment = {};

    await expect(makeHere(held, self, account, steps())).rejects.toBe(cancelled);
    await makeHere(held, self, account, steps());
    await makeHere(held, self, account, steps());

    expect(registerPasskey).toHaveBeenCalledOnce();
    expect(sign).toHaveBeenCalledTimes(2);
  });

  it("passes when CreateKey's answer is lost but ListKeys then lists a key", async () => {
    const list = listing(0);
    await queryClient.ensureQueryData(keysQuery);
    vi.spyOn(apiClient, "createKey").mockImplementation(async () => {
      list.mockResolvedValue(keys(1) as never);
      throw new ApiError("POST", "/self/key", 500, "lost");
    });
    const held: Enrolment = {};
    await makeHere(held, self, account, steps());

    await expect(addHere(held)).resolves.toBeUndefined();
    expect(signalAcceptedCredentials).toHaveBeenCalledOnce();
  });

  it("throws the refusal when ListKeys still lists no key", async () => {
    listing(0);
    const refused = new ApiError("POST", "/self/key", 409, "no");
    vi.spyOn(apiClient, "createKey").mockRejectedValue(refused);
    const held: Enrolment = {};
    await makeHere(held, self, account, steps());

    await expect(addHere(held)).rejects.toBe(refused);
    expect(signalAcceptedCredentials).not.toHaveBeenCalled();
  });
});
