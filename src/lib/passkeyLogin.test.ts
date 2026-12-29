import { ApiError } from "@metacensus/library-api";
import {
  assert,
  authenticatorData,
  FLAG_UP,
  FLAG_UV,
  encodePublicKey,
  generateKeyPair,
  keyId,
  TYPE_GET,
} from "@metacensus/library-api/signing";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, unknown>();
vi.mock("@/lib/indexdb", () => ({
  get: vi.fn(async (key: string) => store.get(key)),
  set: vi.fn(async (key: string, val: unknown) => {
    store.set(key, val);
  }),
}));

import { QueryClient } from "@tanstack/react-query";

import { getPasskey, PasskeyError, passkeyKeyId } from "./passkey";
import { logInWithPasskey, signalAcceptedCredentials } from "./passkeyLogin";
import { fresh, loginChallengeQuery } from "./queries";

const ORIGIN = "http://localhost:5173";
const CHALLENGE = Buffer.alloc(32, 9).toString("base64url");
const challenge = new Uint8Array(Buffer.from(CHALLENGE, "base64url"));
const rawId = new Uint8Array([7, 8, 9]).buffer;

const get = vi.fn<CredentialsContainer["get"]>();
const fetchMock = vi.fn<typeof fetch>();

const bytes = (base64url: string) => new Uint8Array(Buffer.from(base64url, "base64url")).buffer;

const holding =
  (keys: CryptoKeyPair, attachment: AuthenticatorAttachment = "platform"): CredentialsContainer["get"] =>
  async (options) => {
    const assertion = await assert(
      keys.privateKey,
      options?.publicKey?.challenge as Uint8Array<ArrayBuffer>,
      await authenticatorData("localhost", FLAG_UP | FLAG_UV),
      { type: TYPE_GET, origin: ORIGIN }
    );
    return {
      rawId,
      authenticatorAttachment: attachment,
      response: {
        authenticatorData: bytes(assertion.authenticatorData),
        clientDataJSON: bytes(assertion.clientDataJson),
        signature: bytes(assertion.signature),
      },
    } as unknown as PublicKeyCredential;
  };

const session = () => new Response(JSON.stringify({ token: "t", expiresIn: 900, refreshToken: "" }));

/** The API: a challenge, then `login` and `self` answered as given, `self` naming `kid` as the sign-up key by default, and `listed` the public keys `ListKeys` holds. */
const serving = (
  kid: string,
  login = session,
  self = () => new Response(JSON.stringify({ id: "u", userSignature: { keyId: kid } })),
  listed: string[] = []
) =>
  fetchMock.mockImplementation(async (input) => {
    const path = String(input);
    if (path.endsWith("/login-challenge")) return new Response(JSON.stringify({ challenge: CHALLENGE }));
    if (path.endsWith("/login")) return login();
    if (path.endsWith("/self")) return self();
    if (path.endsWith("/self/key"))
      return new Response(
        JSON.stringify({ items: listed.map((publicKey, i) => ({ id: `key:${i}`, content: { publicKey, credentialId: "c", userId: "u" } })) })
      );
    return new Response("{}");
  });

const called = (path: string) => fetchMock.mock.calls.filter(([input]) => String(input).endsWith(path));

const rejection = () =>
  logInWithPasskey(challenge).then(
    () => undefined,
    (error: unknown) => error
  );

let keys: CryptoKeyPair;
let other: CryptoKeyPair;

beforeAll(async () => {
  [keys, other] = await Promise.all([generateKeyPair(), generateKeyPair()]);
});

beforeEach(() => {
  store.clear();
  get.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("navigator", { credentials: { get } });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("logInWithPasskey", () => {
  it("asks for any passkey, verified, over the held challenge before anything awaits, and logs in with its assertion", async () => {
    get.mockImplementation(holding(keys));
    serving(await keyId(keys.publicKey));

    const loggedIn = logInWithPasskey(challenge);
    expect(get).toHaveBeenCalledOnce();
    await loggedIn;

    const options = get.mock.calls[0][0]?.publicKey;
    expect(options).not.toHaveProperty("allowCredentials");
    expect(options?.userVerification).toBe("required");
    expect(Buffer.from(options?.challenge as Uint8Array).toString("base64url")).toBe(CHALLENGE);
    const [login] = called("/login");
    expect(JSON.parse(String(login[1]?.body))).toEqual({
      assertion: {
        authenticatorData: expect.any(String),
        clientDataJson: expect.any(String),
        signature: expect.any(String),
      },
    });
  });

  it.each(Array.from({ length: 8 }, (_, i) => i))(
    "stores the account's key, recovered from the login assertion alone (key %i)",
    async () => {
      const keys = await generateKeyPair();
      const kid = await keyId(keys.publicKey);
      get.mockImplementation(holding(keys));
      serving(kid);

      await logInWithPasskey(challenge);

      const stored = await getPasskey();
      expect(stored).toStrictEqual({ credentialId: rawId, publicKey: expect.any(String) });
      expect(await passkeyKeyId(stored!)).toBe(kid);
    }
  );

  it("marks a key another device holds", async () => {
    get.mockImplementation(holding(keys, "cross-platform"));
    serving(await keyId(keys.publicKey));

    await logInWithPasskey(challenge);

    expect(await getPasskey()).toMatchObject({ otherDevice: true });
  });

  it("logs out a login by a key the account didn't sign up with, and stores nothing", async () => {
    const mine = keys;
    get.mockImplementation(holding(other));
    serving(await keyId(mine.publicKey));

    const error = await rejection();

    expect(error).toBeInstanceOf(PasskeyError);
    expect(error).toMatchObject({ reason: "notAccount" });
    expect(called("/logout")).toHaveLength(1);
    expect(store.size).toBe(0);
  });

  it("stores a second key the account lists, though it is not the sign-up key", async () => {
    const signUp = keys;
    const second = other;
    get.mockImplementation(holding(second, "cross-platform"));
    serving(await keyId(signUp.publicKey), session, undefined, [await encodePublicKey(second.publicKey)]);

    await logInWithPasskey(challenge);

    const stored = await getPasskey();
    expect(stored).toMatchObject({ otherDevice: true, publicKey: await encodePublicKey(second.publicKey) });
    expect(called("/logout")).toHaveLength(0);
  });

  it("logs out a login whose account read fails, and stores nothing", async () => {
    get.mockImplementation(holding(keys));
    serving(await keyId(keys.publicKey), session, () => new Response("boom", { status: 500 }));

    await expect(rejection()).resolves.toMatchObject({ status: 500 });
    expect(called("/logout")).toHaveLength(1);
    expect(store.size).toBe(0);
  });

  it("maps a cancelled sheet to cancelled, without logging in, and stores nothing", async () => {
    const cause = new DOMException("no", "NotAllowedError");
    get.mockRejectedValue(cause);
    serving("any");

    await expect(rejection()).resolves.toMatchObject({ reason: "cancelled", cause });
    expect(called("/login")).toHaveLength(0);
    expect(store.size).toBe(0);
  });

  it("stores nothing when the API refuses the login", async () => {
    get.mockImplementation(holding(keys));
    serving(await keyId(keys.publicKey), () => new Response("unauthenticated", { status: 401 }));

    await expect(rejection()).resolves.toMatchObject({ status: 401 });
    expect(store.size).toBe(0);
  });
});

describe("logInWithPasskey under the Signal API", () => {
  const signal = vi.fn<(options: { rpId: string; credentialId: string }) => Promise<void>>();
  const refusal = (status: number, code: string) => () =>
    new Response(JSON.stringify({ error: "refused", code }), { status, headers: { "Content-Type": "application/json" } });

  const refusedAs = async (login: () => Response) => {
    get.mockImplementation(holding(keys));
    serving("any", login);
    return rejection();
  };

  beforeEach(() => {
    signal.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential: signal });
    vi.stubGlobal("location", { hostname: "localhost" });
  });

  it("signals once, with the page's host and the passkey's rawId, when no account holds the passkey, and says so", async () => {
    const error = await refusedAs(refusal(401, "unknown_key"));

    expect(error).toBeInstanceOf(PasskeyError);
    expect(error).toMatchObject({ reason: "unknownKey", cause: { status: 401 } });
    expect(signal).toHaveBeenCalledOnce();
    expect(signal).toHaveBeenCalledWith({ rpId: "localhost", credentialId: Buffer.from(rawId).toString("base64url") });
    expect(store.size).toBe(0);
  });

  it.each([
    ["refuses the signal", () => signal.mockRejectedValue(new DOMException("no", "SecurityError"))],
    [
      "throws as the signal is called",
      () =>
        signal.mockImplementation(() => {
          throw new TypeError("no");
        }),
    ],
  ])("still says no account holds the passkey when the browser %s", async (_, browser) => {
    browser();

    await expect(refusedAs(refusal(401, "unknown_key"))).resolves.toMatchObject({ reason: "unknownKey" });
    expect(signal).toHaveBeenCalledOnce();
  });

  it.each([
    ["a browser without the Signal API", {}],
    ["a browser without WebAuthn's PublicKeyCredential", undefined],
  ])("on %s, says no account holds the passkey, and nothing throws from the check", async (_, global) => {
    vi.stubGlobal("PublicKeyCredential", global);

    await expect(refusedAs(refusal(401, "unknown_key"))).resolves.toMatchObject({ reason: "unknownKey" });
  });

  const offline = new TypeError("Failed to fetch");

  it.each([
    [
      "a plain unauthenticated refusal, as for a passkey an open device link holds",
      refusal(401, "unauthenticated"),
      { status: 401, failure: { code: "unauthenticated" } },
    ],
    ["a 401 with no code", () => new Response("unauthenticated", { status: 401 }), { status: 401, failure: undefined }],
    ["the rate limit", refusal(429, "rate_limited"), { status: 429 }],
    ["an unavailable server", refusal(503, "unavailable"), { status: 503 }],
  ])("sends no signal on %s, and surfaces the API's refusal", async (_, login, surfaced) => {
    const error = await refusedAs(login);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject(surfaced);
    expect(signal).not.toHaveBeenCalled();
  });

  it("sends no signal on a login that never reaches the API, and surfaces its failure", async () => {
    const error = await refusedAs(() => {
      throw offline;
    });

    expect(error).toBe(offline);
    expect(signal).not.toHaveBeenCalled();
  });

  it("asks a device link's sign-in for the link's passkey alone, and on unknown_key sends no signal and says it joined no account", async () => {
    get.mockImplementation(holding(keys));
    serving("any", refusal(401, "unknown_key"));

    const error = await logInWithPasskey(challenge, { linking: rawId }).catch((e: unknown) => e);

    expect(get.mock.calls[0][0]?.publicKey?.allowCredentials).toEqual([{ type: "public-key", id: rawId }]);
    expect(error).toMatchObject({ reason: "unlinked" });
    expect(signal).not.toHaveBeenCalled();
  });

  it("sends no signal on a cancelled prompt", async () => {
    get.mockRejectedValue(new DOMException("no", "NotAllowedError"));
    serving("any");

    await expect(rejection()).resolves.toMatchObject({ reason: "cancelled" });
    expect(signal).not.toHaveBeenCalled();
  });

  it("sends no signal on a login by a key the account does not hold", async () => {
    get.mockImplementation(holding(keys));
    serving(await keyId(other.publicKey));

    await expect(rejection()).resolves.toMatchObject({ reason: "notAccount" });
    expect(signal).not.toHaveBeenCalled();
  });
});

describe("loginChallengeQuery", () => {
  it("holds the API's challenge as bytes, until its expiry", async () => {
    const expires = new Date(Date.now() + 5 * 60_000).toISOString();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ challenge: CHALLENGE, expires })));

    const held = await new QueryClient().fetchQuery(loginChallengeQuery);

    expect(held.bytes).toEqual(challenge);
    expect(held.expires).toBeLessThanOrEqual(Date.parse(expires));
    expect(held.expires).toBeGreaterThan(Date.parse(expires) - 1_000);
    expect(fresh(held)).toBe(true);
  });

  describe("under a skewed clock", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /** Fetches a challenge the server says expires in five minutes, read by a client clock `skewMs` off the server's. */
    const heldUnder = async (skewMs: number) => {
      const server = Date.now();
      vi.useFakeTimers({ now: server + skewMs, toFake: ["Date"] });
      const expires = new Date(server + 5 * 60_000).toISOString();
      fetchMock.mockResolvedValue(new Response(JSON.stringify({ challenge: CHALLENGE, expires })));
      const client = new QueryClient();
      const held = await client.fetchQuery(loginChallengeQuery);
      const query = client.getQueryCache().find({ queryKey: loginChallengeQuery.queryKey })!;
      const interval = (loginChallengeQuery.refetchInterval as unknown as (q: typeof query) => number | false)(query);
      return { held, interval };
    };

    it("ten minutes ahead, holds the challenge stale and sets no timer, so the press fetches one", async () => {
      const { held, interval } = await heldUnder(10 * 60_000);

      expect(fresh(held)).toBe(false);
      expect(interval).toBe(false);
    });

    it("ten minutes behind, holds it no longer than the contract's five minutes", async () => {
      const { held, interval } = await heldUnder(-10 * 60_000);

      expect(fresh(held)).toBe(true);
      expect(held.expires - Date.now()).toBeLessThanOrEqual(5 * 60_000);
      expect(interval).toBeGreaterThan(4 * 60_000);
      expect(interval).toBeLessThanOrEqual(4.5 * 60_000);
    });
  });

  it.each([
    ["in five minutes", 5 * 60_000, true],
    ["in twenty seconds", 20_000, false],
    ["already", -1, false],
  ])("counts a challenge that expires %s as fresh: %s", (_, inMs, isFresh) => {
    expect(fresh({ bytes: challenge, expires: Date.now() + inMs })).toBe(isFresh);
    expect(fresh(undefined)).toBe(false);
  });

  it("fetches again as the challenge nears its expiry, and on focus once stale", async () => {
    const client = new QueryClient();
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ challenge: CHALLENGE, expires: new Date(Date.now() + 60_000).toISOString() }))
    );
    await client.fetchQuery(loginChallengeQuery);
    const query = client.getQueryCache().find({ queryKey: loginChallengeQuery.queryKey })!;
    const { staleTime, refetchInterval } = loginChallengeQuery;

    expect(loginChallengeQuery.refetchOnWindowFocus).toBe(true);
    for (const option of [staleTime, refetchInterval] as const) {
      const ms = (option as unknown as (q: typeof query) => number)(query);
      expect(ms).toBeGreaterThan(25_000);
      expect(ms).toBeLessThanOrEqual(30_000);
    }
  });
});

describe("signalAcceptedCredentials", () => {
  const signalAll = vi.fn<(options: { rpId: string; userId: string; allAcceptedCredentialIds: string[] }) => Promise<void>>();
  const userHandle = "aGFuZGxl";
  const items = [
    { credentialId: "Y3JlZA", keyId: "k1" },
    { credentialId: "c2Vjb25k", keyId: "k2" },
  ];
  const answer = (body: unknown) => () => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  const listing = answer({ items, userHandle });
  const isCredentials = (input: unknown) => new URL(String(input), ORIGIN).pathname.endsWith("/self/credential");
  const reads = () => fetchMock.mock.calls.filter(([input]) => isCredentials(input));

  /** `ListCredentials` answered by `credentials`, every other route as `fetchMock` already answers it. */
  const listingAs = (credentials: () => Response) => {
    const rest = fetchMock.getMockImplementation() ?? (async () => new Response("{}"));
    fetchMock.mockImplementation(async (input, init) => (isCredentials(input) ? credentials() : rest(input, init)));
  };

  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

  beforeEach(() => {
    signalAll.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("PublicKeyCredential", { signalAllAcceptedCredentials: signalAll });
    vi.stubGlobal("location", { hostname: "localhost" });
  });

  it("signals once, with the page's host, the account's handle and every credential it lists, on a successful read", async () => {
    listingAs(listing);

    await signalAcceptedCredentials();

    expect(signalAll).toHaveBeenCalledOnce();
    expect(signalAll).toHaveBeenCalledWith({ rpId: "localhost", userId: userHandle, allAcceptedCredentialIds: ["Y3JlZA", "c2Vjb25k"] });
  });

  it("reads the list afresh on each call", async () => {
    listingAs(listing);

    await signalAcceptedCredentials();
    await signalAcceptedCredentials();

    expect(reads()).toHaveLength(2);
    expect(signalAll).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a 501", () => new Response("unimplemented", { status: 501 })],
    ["a 500", () => new Response("boom", { status: 500 })],
    ["a read that never reaches the API", () => {
      throw new TypeError("Failed to fetch");
    }],
    ["an empty list", answer({ items: [], userHandle })],
    ["a list left out", answer({ userHandle })],
    ["an empty handle", answer({ items, userHandle: "" })],
    ["a handle left out", answer({ items })],
  ])("sends no signal on %s, and resolves", async (_, credentials) => {
    listingAs(credentials);

    await expect(signalAcceptedCredentials()).resolves.toBeUndefined();
    expect(reads()).toHaveLength(1);
    expect(signalAll).not.toHaveBeenCalled();
  });

  it.each([
    ["refuses the signal", () => signalAll.mockRejectedValue(new DOMException("no", "SecurityError"))],
    [
      "throws as the signal is called",
      () =>
        signalAll.mockImplementation(() => {
          throw new TypeError("no");
        }),
    ],
  ])("resolves when the browser %s", async (_, browser) => {
    browser();
    listingAs(listing);

    await expect(signalAcceptedCredentials()).resolves.toBeUndefined();
    expect(signalAll).toHaveBeenCalledOnce();
  });

  it.each([
    ["a browser without the method", {}],
    ["a browser without WebAuthn's PublicKeyCredential", undefined],
  ])("on %s, reads nothing and resolves", async (_, global) => {
    vi.stubGlobal("PublicKeyCredential", global);
    listingAs(listing);

    await expect(signalAcceptedCredentials()).resolves.toBeUndefined();
    expect(reads()).toHaveLength(0);
  });

  it.each([
    ["a login", {}],
    ["a device link's sign-in", { linking: rawId }],
  ])("runs after %s stores its key", async (_, options) => {
    get.mockImplementation(holding(keys));
    serving(await keyId(keys.publicKey));
    listingAs(listing);

    await logInWithPasskey(challenge, options);

    await vi.waitFor(() => expect(signalAll).toHaveBeenCalledOnce());
    expect(await getPasskey()).toBeDefined();
    expect(signalAll).toHaveBeenCalledWith({ rpId: "localhost", userId: userHandle, allAcceptedCredentialIds: ["Y3JlZA", "c2Vjb25k"] });
  });

  it.each([
    ["by a key the account does not hold", async () => serving(await keyId(other.publicKey))],
    ["the API refuses", async () => serving(await keyId(keys.publicKey), () => new Response("unauthenticated", { status: 401 }))],
  ])("reads nothing after a login %s", async (_, serve) => {
    get.mockImplementation(holding(keys));
    await serve();
    listingAs(listing);

    await expect(rejection()).resolves.toBeDefined();
    await settled();

    expect(reads()).toHaveLength(0);
    expect(signalAll).not.toHaveBeenCalled();
  });
});
