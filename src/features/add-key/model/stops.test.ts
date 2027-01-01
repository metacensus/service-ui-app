import { describe, expect, it } from "vitest";

import { stopOf, stops } from "./stops";

describe("stopOf", () => {
  it.each([
    ["a request gone or expired", { status: 404, code: "not_found" }, "expired"],
    ["a 404 with no code", { status: 404 }, "expired"],
    ["a request already used", { status: 409 }, "used"],
    ["an account the request names that is gone", { status: 404, code: "account_not_found" }, "accountGone"],
    ["a renewal whose key or account was removed", { status: 401, code: "account_gone" }, "signedOut"],
    ["a possession the server could not verify", { status: 400, code: "possession_invalid" }, undefined],
    ["a 401 for another reason", { status: 401 }, undefined],
    ["a server failure", { status: 503 }, undefined],
  ] as const)("maps %s", (_, refusal, stop) => {
    expect(stopOf(refusal)).toBe(stop);
  });
});

describe("stops", () => {
  it.each(Object.entries(stops))("%s names no kind of device or gesture", (_, { title, body }) => {
    expect(`${title} ${body}`).not.toMatch(/touch|phone|macbook|iphone|laptop|tablet|fingerprint|face id/i);
  });

  it("gives a signed-out device the log-in page's way on", () => {
    expect(stops.signedOut.body).toContain(
      "Sign in with another passkey, or add a key here from a device that's signed in.",
    );
  });
});
