import { ApiError } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import { PasskeyError } from "@/lib/passkey";
import { revokeFailure } from "./Revoke";

const refusal = (status: number, code: string) =>
  new ApiError("POST", "/api/v1/self/key-revocation", status, JSON.stringify({ error: code, code }));

describe("revokeFailure", () => {
  it("says a revocation that would leave fewer than two live keys apart from one already made", () => {
    expect(revokeFailure(refusal(409, "too_few_keys"))).toBe("Your account keeps at least 2 live keys, so this passkey was not revoked.");
    expect(revokeFailure(refusal(409, "already_exists"))).toBe("That passkey is already revoked.");
  });

  it("says a service that does not serve revocations changed nothing", () => {
    expect(revokeFailure(refusal(501, "unimplemented"))).toBe("Revoking a passkey is not available yet. Nothing was changed.");
  });

  it("says a rate refusal as the rate limit", () => {
    expect(revokeFailure(new ApiError("POST", "/api/v1/self/key-revocation", 429, "slow down"))).toMatch(
      /^Too many attempts to revoke a passkey: the rate limit is reached\./
    );
  });

  it("says a failed save as any signed write's, asking to try again", () => {
    expect(revokeFailure(new PasskeyError("unset"))).toMatch(/^The revocation was not saved: /);
    expect(revokeFailure(refusal(500, "internal"))).toMatch(/was not saved\. Try again\.$/);
  });
});
