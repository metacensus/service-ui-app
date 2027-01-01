import { describe, expect, it } from "vitest";

import { accountOf, keyCount } from "./keys";

describe("keyCount", () => {
  const live = (count: number) => ({
    data: { items: Array.from({ length: count }, (_, index) => ({ credentialId: `c${index}`, keyId: `k${index}` })), userHandle: "dXNlcg" },
    isError: false,
  });

  it("reads the keys the server holds live as one or more", () => {
    expect(keyCount(live(1))).toBe("one");
    expect(keyCount(live(2))).toBe("more");
    expect(keyCount(live(3))).toBe("more");
  });

  it("reads a failed read as unread, never as one key, even past a list it read before", () => {
    expect(keyCount({ isError: true })).toBe("unread");
    expect(keyCount({ ...live(1), isError: true })).toBe("unread");
  });

  it("reads a list of none, an account whose passkeys the store does not hold, as unread", () => {
    expect(keyCount(live(0))).toBe("unread");
  });

  it("claims nothing while the read loads", () => {
    expect(keyCount({ isError: false })).toBeUndefined();
  });
});

describe("accountOf", () => {
  const items = [{ credentialId: "AQID", keyId: "k" }];

  it("takes a list whose handle is base64url of 1 to 64 bytes", () => {
    for (const userHandle of ["AQ", "dXNlcg", "A".repeat(86)]) {
      expect(accountOf({ items, userHandle })).toEqual({ items, userHandle });
    }
  });

  it("reads a missing, malformed or out-of-bounds handle as no account to add a key under", () => {
    for (const userHandle of ["", "%%%", "dXN+cg", "A".repeat(88)]) {
      expect(accountOf({ items, userHandle })).toBeUndefined();
    }
    expect(accountOf(undefined)).toBeUndefined();
  });
});
