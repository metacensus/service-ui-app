import { ApiError } from "@metacensus/library-api";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";


import { PasskeyError, passkeyReasons } from "@/lib/passkey";
import { LOGIN_PATH } from "@/lib/session";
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
    expect(html).toContain("A phone holding your passkey can sign you in here too");
    expect(html).toContain("This device then keeps no key");
  });
});

describe("log-in opened with a destination", () => {
  it("keeps the destination", async () => {
    router.update({
      ...router.options,
      history: createMemoryHistory({ initialEntries: [`${LOGIN_PATH}?redirect=${encodeURIComponent("/device/approve#BCDFGHJK")}`] }),
    });
    await router.load();

    expect(router.state.matches.at(-1)?.search).toEqual({ redirect: "/device/approve#BCDFGHJK" });
  });
});

describe("logInError", () => {
  it.each([
    ["a cancelled prompt", new PasskeyError("cancelled"), passkeyReasons.cancelled],
    ["another account's key", new PasskeyError("notAccount"), passkeyReasons.notAccount],
    ["a passkey no account holds", new PasskeyError("unknownKey"), passkeyReasons.unknownKey],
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
