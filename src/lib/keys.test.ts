import { describe, expect, it } from "vitest";

import { accountOf, keyCount } from "./keys";

describe("keyCount", () => {
  it("reads a list with nothing besides the sign-up key as one key, and a list with any as more", () => {
    expect(keyCount({ data: [], isError: false })).toBe("one");
    expect(keyCount({ data: [{}], isError: false })).toBe("more");
    expect(keyCount({ data: [{}, {}], isError: false })).toBe("more");
  });

  it("reads a failed read as unread, never as one key, even past a list it read before", () => {
    expect(keyCount({ isError: true })).toBe("unread");
    expect(keyCount({ data: [], isError: true })).toBe("unread");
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
