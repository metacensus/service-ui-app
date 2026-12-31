import { ApiError, type KeyRecord } from "@metacensus/library-api";
import { encodePublicKey, generateKeyPair, keyId } from "@metacensus/library-api/signing";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PasskeyError, type Passkey } from "@/lib/passkey";
import { keysQuery, revocationsQuery } from "@/lib/keys";
import queryClient from "@/lib/queryClient";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { canSignOf, recheckSigning, useCanSign, useKeyAttention } from "./useCanSign";
import { canSignQuery, isSignUpKey, keyHeld } from "./keys";

const { getPasskey } = vi.hoisted(() => ({
  getPasskey: vi.fn<() => Promise<Passkey | undefined>>(),
}));
vi.mock("@/lib/passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkey")>()),
  getPasskey,
}));

const fetchMock = vi.fn<typeof fetch>();

async function storedKey() {
  const { publicKey } = await generateKeyPair();
  const passkey: Passkey = { credentialId: new ArrayBuffer(1), publicKey: await encodePublicKey(publicKey) };
  return { passkey, kid: await keyId(publicKey) };
}

let mine: Awaited<ReturnType<typeof storedKey>>;
let other: Awaited<ReturnType<typeof storedKey>>;

beforeAll(async () => {
  [mine, other] = await Promise.all([storedKey(), storedKey()]);
});

/** `GET /self`, signed at sign-up by the key `kid` names, and `GET /self/key`, listing `enrolled`. */
const signedUpWith = (kid: string, enrolled: string[] = []) =>
  fetchMock.mockImplementation(async (input) =>
    String(input).endsWith("/self/key")
      ? new Response(JSON.stringify({ items: enrolled.map((publicKey) => ({ id: "key:1", content: { publicKey } })) }))
      : new Response(JSON.stringify({ id: "u", userSignature: { keyId: kid } }))
  );

const canSign = () => new QueryClient().fetchQuery(canSignQuery);

beforeEach(() => {
  queryClient.clear();
  getPasskey.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("canSignQuery", () => {
  it("is false on a device with no stored passkey", async () => {
    getPasskey.mockResolvedValue(undefined);
    signedUpWith("account-key");

    await expect(canSign()).resolves.toBe(false);
  });

  it("is false when the stored passkey is another account's", async () => {
    const theirs = other;
    getPasskey.mockResolvedValue(theirs.passkey);
    signedUpWith(mine.kid);

    await expect(canSign()).resolves.toBe(false);
  });

  it("is true when the stored passkey is the one the account signed up with", async () => {
    getPasskey.mockResolvedValue(mine.passkey);
    signedUpWith(mine.kid);

    await expect(canSign()).resolves.toBe(true);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContainEqual(expect.stringMatching(/\/self$/));
    expect(fetchMock.mock.calls.map(([url]) => String(url)).some((url) => url.endsWith("/self/key"))).toBe(false);
  });

  it("is true when the stored passkey is one the account enrolled", async () => {
    const enrolled = mine;
    getPasskey.mockResolvedValue(enrolled.passkey);
    signedUpWith("account-key", [enrolled.passkey.publicKey]);

    await expect(canSign()).resolves.toBe(true);
  });

  it("is false when the account enrolled other keys than the stored passkey", async () => {
    getPasskey.mockResolvedValue(mine.passkey);
    signedUpWith("account-key", [other.passkey.publicKey]);

    await expect(canSign()).resolves.toBe(false);
  });
});

describe("keyHeld", () => {
  it("names the sign-up key without reading the list", async () => {
    signedUpWith(mine.kid);

    await expect(keyHeld(mine.passkey)).resolves.toBe("signUp");
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/self/key"))).toBe(false);
  });

  it("names a listed key, and none for a key the account does not hold", async () => {
    const enrolled = mine;
    const stranger = other;
    signedUpWith("account-key", [enrolled.passkey.publicKey]);

    await expect(keyHeld(enrolled.passkey)).resolves.toBe("listed");
    await expect(keyHeld(stranger.passkey)).resolves.toBeUndefined();
    await expect(isSignUpKey(enrolled.passkey)).resolves.toBe(false);
  });
});

describe("useKeyAttention", () => {
  const key = { id: "key:1", recorded: "2026-02-03T00:00:00Z" } as KeyRecord;
  const read = (canSign?: boolean, listed?: KeyRecord[]) => {
    queryClient.clear();
    if (canSign !== undefined) queryClient.setQueryData(canSignQuery.queryKey, canSign);
    if (listed) {
      queryClient.setQueryData(keysQuery.queryKey, listed);
      queryClient.setQueryData(revocationsQuery.queryKey, []);
    }
    return renderToStaticMarkup(createElement(() => String(useKeyAttention())));
  };

  it("asks for a key on this device first, since a session without one cannot sign", () => {
    expect(read(false, [])).toBe("no-device-key");
    expect(read(false, [key])).toBe("no-device-key");
  });

  it("asks for a second key when the account lists none, or the one it lists is removed", () => {
    expect(read(true, [])).toBe("second-key");
    read(true, [key]);
    queryClient.setQueryData(revocationsQuery.queryKey, [{ id: "key-revocation:1", recorded: "2026-12-20T00:00:00Z", keyIds: ["kid-1"], userId: "u1" }]);
    expect(renderToStaticMarkup(createElement(() => String(useKeyAttention())))).toBe("second-key");
  });

  it("claims nothing for a session that signs on an account with a listed key, or while the reads load", () => {
    expect(read(true, [key])).toBe("undefined");
    expect(read(undefined, undefined)).toBe("undefined");
  });
});

describe("canSignOf", () => {
  it("is what the read says once it holds an answer", () => {
    expect(canSignOf({ data: true, isError: false })).toBe("yes");
    expect(canSignOf({ data: false, isError: false })).toBe("no");
  });

  it("is checking while the read loads, and unread when it fails, never yes", () => {
    expect(canSignOf({ isError: false })).toBe("checking");
    expect(canSignOf({ isError: true })).toBe("unread");
  });
});

describe("useCanSign", () => {
  it("is checking while the reads load, then what they say", () => {
    const read = () => renderToStaticMarkup(createElement(() => useCanSign()));
    queryClient.clear();
    expect(read()).toBe("checking");
    queryClient.setQueryData(canSignQuery.queryKey, true);
    expect(read()).toBe("yes");
    queryClient.setQueryData(canSignQuery.queryKey, false);
    expect(read()).toBe("no");
  });
});

describe("recheckSigning", () => {
  const invalidated = () => queryClient.getQueryState(canSignQuery.queryKey)?.isInvalidated;
  const failedWrite = (error: Error) =>
    queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => Promise.reject(error) })
      .execute(undefined)
      .catch(() => {});

  beforeEach(() => {
    queryClient.clear();
    queryClient.setQueryData(canSignQuery.queryKey, true);
  });

  it("reads again after a write the API rejects", async () => {
    await failedWrite(new ApiError("POST", "/topic", 400, ""));
    expect(invalidated()).toBe(true);
  });

  it("leaves the read alone when the passkey prompt fails before the API is asked", async () => {
    await failedWrite(new PasskeyError("cancelled"));
    recheckSigning(new PasskeyError("failed"));
    expect(invalidated()).toBe(false);
  });
});
