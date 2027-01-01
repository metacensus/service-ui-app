import { ApiError } from "@metacensus/library-api";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";


import { PasskeyError, passkeyReasons } from "@/lib/passkey";
import { LOGIN_PATH, markKeyRemoved } from "@/lib/session";
import { router } from "@/router";
import { logInError } from "./page";

describe(LOGIN_PATH, () => {
  const markup = async () => {
    router.update({ ...router.options, history: createMemoryHistory({ initialEntries: [LOGIN_PATH] }) });
    await router.load();
    return renderToString(<RouterProvider router={router} />);
  };

  it("links to sign-up, with no closed-beta or invitation copy", async () => {
    const html = await markup();

    expect(html).toContain('href="/sign-up"');
    expect(html).not.toContain("closed beta");
    expect(html).not.toMatch(/invit/i);
  });

  it("asks for a passkey alone, and says a phone can sign in while this device keeps no key", async () => {
    const html = await markup();

    expect(html).toContain("Sign in with a passkey");
    expect(html).not.toMatch(/<input/);
    expect(html).toContain("A passkey on another device can sign you in here too");
    expect(html).toContain("This device then keeps no key");
  });

  describe("after a renewal refused because this device's key was removed", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("says the device was signed out in words true whether or not the account remains, once", async () => {
      const held = new Map<string, string>();
      vi.stubGlobal("sessionStorage", {
        getItem: (key: string) => held.get(key) ?? null,
        setItem: (key: string, value: string) => void held.set(key, value),
        removeItem: (key: string) => void held.delete(key),
      });
      markKeyRemoved();

      const html = await markup();

      expect(html).toContain("You were signed out");
      expect(html).toContain("The key this device signed in with was removed, or its account was.");
      expect(html).not.toMatch(/account (was removed|no longer exists)/);
      expect(await markup()).not.toContain("You were signed out");
    });
  });
});

describe("log-in opened with a destination", () => {
  it("keeps the destination", async () => {
    router.update({
      ...router.options,
      history: createMemoryHistory({ initialEntries: [`${LOGIN_PATH}?redirect=${encodeURIComponent("/topics/t1#keys")}`] }),
    });
    await router.load();

    expect(router.state.matches.at(-1)?.search).toEqual({ redirect: "/topics/t1#keys" });
  });
});

describe("logInError", () => {
  it.each([
    ["a cancelled prompt", new PasskeyError("cancelled"), passkeyReasons.cancelled],
    ["another account's key", new PasskeyError("notAccount"), passkeyReasons.notAccount],
  ])("says %s in the shared words", (_, error, text) => {
    expect(logInError(error)).toBe(text);
  });

  it("says the passkey did not sign in, claiming no cause, when the API refuses it", () => {
    expect(logInError(new ApiError("POST", "/login", 401, "unauthenticated"))).toBe("That passkey didn't sign you in. Try again, or get started if you're new to MetaCensus.");
  });

  it("names the rate limit and when to try again on a 429", () => {
    const error = new ApiError("POST", "/login", 429, "rate_limited", new Headers({ "Retry-After": "45" }));
    expect(logInError(error)).toMatch(/rate limit.*45 seconds/);
  });

  it("does not show the server's body", () => {
    expect(logInError(new ApiError("POST", "/login", 500, "pq: boom"))).toBe("We couldn't sign you in. Try again.");
  });
});
