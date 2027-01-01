import { ApiError, apiPrefix } from "@metacensus/library-api";
import { afterEach, describe, expect, it, vi } from "vitest";

import { rateLimitMessage } from "./apiClient";
import { isUnserved } from "./failure";

const answered = (status: number, code?: string) =>
  new ApiError("GET", "/x", status, code ? JSON.stringify({ error: "", code }) : "");

describe("isUnserved", () => {
  it.each([
    ["a bare 501", answered(501), true],
    ["a 503 coded unavailable", answered(503, "unavailable"), true],
    ["a bare 503", answered(503), false],
    ["a 404", answered(404), false],
    ["a 500", answered(500, "internal"), false],
    ["an error that is not the API's", new Error("boom"), false],
  ])("reads %s", (_, error, expected) => {
    expect(isUnserved(error)).toBe(expected);
  });
});

describe("a refresh refused for rate", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A fresh module, so no test inherits another's session. */
  const freshClient = async () => {
    vi.resetModules();
    return (await import("./apiClient")).apiClient;
  };

  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
  const limited = (seconds: string) => json(429, { error: "", code: "rate_limited" }, { "Retry-After": seconds });

  /** The API: `/refresh` answers from `refreshes` in turn; anything else wants the fresh token. */
  const stubApi = (refreshes: Response[]) => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const auth = new Headers(init?.headers).get("Authorization");
      calls.push(`${path} ${auth ?? ""}`.trim());
      if (path === `${apiPrefix}/refresh`) return refreshes.shift()!;
      if (path === `${apiPrefix}/logout`) return json(200, {});
      return auth === "Bearer fresh" ? json(200, { id: "7" }) : json(401, { error: "", code: "unauthenticated" });
    });
    return calls;
  };

  it("waits out Retry-After, refreshes again and replays the request, keeping the session", async () => {
    const client = await freshClient();
    vi.useFakeTimers();
    const calls = stubApi([limited("2"), json(200, { token: "fresh", expiresIn: 300 })]);

    const self = client.getSelf({});
    await vi.advanceTimersByTimeAsync(1_999);
    expect(calls.filter((call) => call.startsWith(`${apiPrefix}/refresh`))).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(self).resolves.toMatchObject({ id: "7" });
    expect(client.token).toBe("fresh");
    expect(calls).toEqual([`${apiPrefix}/self`, `${apiPrefix}/refresh`, `${apiPrefix}/refresh`, `${apiPrefix}/self Bearer fresh`]);
  });

  it("shares one waiting refresh among concurrent requests", async () => {
    const client = await freshClient();
    vi.useFakeTimers();
    const calls = stubApi([limited("1"), json(200, { token: "fresh", expiresIn: 300 })]);

    const both = Promise.all([client.getSelf({}), client.getSelf({})]);
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(both).resolves.toHaveLength(2);
    expect(calls.filter((call) => call === `${apiPrefix}/refresh`)).toHaveLength(2);
  });

  it("keeps the session when the wait is too long, failing the request instead", async () => {
    const client = await freshClient();
    stubApi([limited("3600")]);
    await expect(client.resume()).rejects.toMatchObject({ status: 429, retryAfter: 3600 });
  });

  it("stops waiting when the member logs out", async () => {
    const client = await freshClient();
    vi.useFakeTimers();
    const calls = stubApi([limited("60")]);

    const resumed = client.resume();
    const rejected = expect(resumed).rejects.toMatchObject({ status: 429 });
    await vi.advanceTimersByTimeAsync(0);
    await client.logout();
    await rejected;
    expect(calls).toEqual([`${apiPrefix}/refresh`, `${apiPrefix}/logout`]);
  });

  it("ends the session in this page when the server refuses the logout", async () => {
    const client = await freshClient();
    const calls = stubApi([json(200, { token: "fresh", expiresIn: 300 })]);
    await client.resume();
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${String(input)} ${new Headers(init?.headers).get("Authorization") ?? ""}`.trim());
      return String(input).endsWith("/logout") ? json(500, {}) : json(401, { error: "", code: "unauthenticated" });
    });

    await expect(client.logout()).rejects.toMatchObject({ status: 500 });
    await expect(client.resume()).resolves.toBe(false);
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { pathname: "/dashboard", search: "", hash: "", assign } });
    await expect(client.getSelf({})).rejects.toMatchObject({ status: 401 });
    // The logout's caller owns navigation, so a 401 after it does not.
    expect(assign).not.toHaveBeenCalled();
    await expect(client.logout()).rejects.toMatchObject({ status: 500 });

    expect(client.ended).toBe(true);
    expect(calls.slice(1)).toEqual([
      `${apiPrefix}/logout Bearer fresh`,
      `${apiPrefix}/self`,
      `${apiPrefix}/logout Bearer fresh`,
    ]);
  });

  it("names when to try again", () => {
    const refused = new ApiError("POST", "/login", 429, "", new Headers({ "Retry-After": "0" }));
    expect(rateLimitMessage(refused, "sign in")).toBe("Too many attempts to sign in: the rate limit is reached. Try again in 1 second.");
  });
});

describe("a session that ends under a request on a gated page", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("goes to log-in returning to the page, its search and hash included", async () => {
    vi.resetModules();
    const { apiClient, sessionHeaders } = await import("./apiClient");
    vi.stubGlobal("fetch", async () =>
      new Response(JSON.stringify({ error: "", code: "unauthenticated" }), { status: 401, headers: { "Content-Type": "application/json" } })
    );
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { pathname: "/topics/t1", search: "?a=1", hash: "#keys", assign } });

    await expect(apiClient.getSelf({})).rejects.toMatchObject({ status: 401 });
    await sessionHeaders();

    const logIn = "/log-in?redirect=%2Ftopics%2Ft1%3Fa%3D1%23keys";
    expect(assign.mock.calls).toEqual([[logIn], [logIn]]);
  });

  it("stays on log-in, keeping its return path", async () => {
    vi.resetModules();
    const { apiClient } = await import("./apiClient");
    vi.stubGlobal("fetch", async () => new Response("", { status: 401 }));
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { pathname: "/log-in", search: "?redirect=%2Fdashboard", hash: "", assign } });

    await expect(apiClient.getSelf({})).rejects.toMatchObject({ status: 401 });
    expect(assign).not.toHaveBeenCalled();
  });
});

/** A tab's session storage, which this suite's Node environment lacks. */
const tabStorage = () => {
  const held = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
    removeItem: (key: string) => void held.delete(key),
  });
};

describe("a key request's session", () => {
  afterEach(() => vi.unstubAllGlobals());

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const id = "r".repeat(43);
  const sessionPath = `${apiPrefix}/key-request/${id}/session`;

  it("begins the session the new device takes, and sends its token after", async () => {
    vi.resetModules();
    const { apiClient } = await import("./apiClient");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${String(input)} ${new Headers(init?.headers).get("Authorization") ?? ""}`.trim());
      return String(input) === sessionPath ? json(200, { token: "taken", expiresIn: 900, refreshToken: "" }) : json(200, { id: "u1" });
    });

    await apiClient.createKeyRequestSession({ keyRequestId: id, sessionSecret: "c2VjcmV0" });
    await apiClient.getSelf({});

    expect(calls).toEqual([sessionPath, `${apiPrefix}/self Bearer taken`]);
  });

  it("answers a wrong secret's 401 as a refusal, sending nobody to log in", async () => {
    vi.resetModules();
    const { apiClient } = await import("./apiClient");
    vi.stubGlobal("fetch", async () => json(401, { error: "", code: "unauthenticated" }));
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { pathname: "/add-key", search: "", hash: "#x", assign } });

    await expect(apiClient.createKeyRequestSession({ keyRequestId: id, sessionSecret: "x" })).rejects.toMatchObject({ status: 401 });
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("a renewal refused because the key or its account is gone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("marks the sign-out for log-in to say why, once", async () => {
    vi.resetModules();
    tabStorage();
    const { apiClient, sessionHeaders } = await import("./apiClient");
    const { takeKeyRemoved } = await import("./session");
    vi.stubGlobal("fetch", async () =>
      new Response(JSON.stringify({ error: "", code: "account_gone" }), { status: 401, headers: { "Content-Type": "application/json" } })
    );
    vi.stubGlobal("window", { location: { pathname: "/topics", search: "", hash: "", assign: vi.fn() } });

    await expect(apiClient.getSelf({})).rejects.toMatchObject({ status: 401 });
    await sessionHeaders();

    expect(takeKeyRemoved()).toBe(true);
    expect(takeKeyRemoved()).toBe(false);
  });
});

describe("a sign-up in a tab whose last session expired", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("begins the new account without the log-in's one-key warning", async () => {
    vi.resetModules();
    tabStorage();
    const { Client } = await import("@metacensus/library-api");
    const { apiClient } = await import("./apiClient");
    const { keyWarningOpen, openKeyWarning } = await import("./session");
    vi.spyOn(Client.prototype, "signUp").mockResolvedValue({ token: "new", expiresIn: 900, refreshToken: "" });
    // A log-in opened the warning, and its session expired without a logout to close it.
    openKeyWarning();

    await apiClient.signUp({} as never);

    expect(keyWarningOpen()).toBe(false);
  });
});
