import { ApiError } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import { PasskeyError } from "@/lib/passkey";
import { revokeFailure } from "./Revoke";

const refusal = (status: number, code: string) =>
  new ApiError("POST", "/api/v1/self/key-revocation", status, JSON.stringify({ error: code, code }));

describe("revokeFailure", () => {
  it("says a removal that would leave no key apart from one already made", () => {
    expect(revokeFailure(refusal(409, "too_few_keys"))).toBe("Your account keeps at least one key, so this passkey was not removed.");
    expect(revokeFailure(refusal(409, "already_exists"))).toBe("That passkey is already removed.");
  });

  it("says a service that does not serve removals changed nothing", () => {
    expect(revokeFailure(refusal(501, "unimplemented"))).toBe("Removing a passkey is not available yet. Nothing was changed.");
  });

  it("says a rate refusal as the rate limit", () => {
    expect(revokeFailure(new ApiError("POST", "/api/v1/self/key-revocation", 429, "slow down"))).toMatch(
      /^Too many attempts to remove a passkey: the rate limit is reached\./
    );
  });

  it("says a failed save as any signed write's, asking to try again", () => {
    expect(revokeFailure(new PasskeyError("unset"))).toMatch(/^The removal was not saved: /);
    expect(revokeFailure(refusal(500, "internal"))).toMatch(/was not saved\. Try again\.$/);
  });
});
