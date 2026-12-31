import { describe, expect, it } from "vitest";

import { accountOf, keyCount } from "./keys";

describe("keyCount", () => {
  const none = { data: [], isError: false };
  const revocation = (keyIds: string[]) => ({ id: "key-revocation:1", recorded: "2026-12-20T00:00:00Z", keyIds, userId: "u1" });

  it("reads the sign-up key and the listed keys, less those a revocation names, as one live key or more", () => {
    expect(keyCount({ data: [], isError: false }, none)).toBe("one");
    expect(keyCount({ data: [{}], isError: false }, none)).toBe("more");
    expect(keyCount({ data: [{}, {}], isError: false }, none)).toBe("more");
    expect(keyCount({ data: [{}], isError: false }, { data: [revocation(["a"])], isError: false })).toBe("one");
    expect(keyCount({ data: [{}, {}], isError: false }, { data: [revocation(["a"])], isError: false })).toBe("more");
    expect(keyCount({ data: [{}, {}], isError: false }, { data: [revocation(["a"]), revocation(["b"])], isError: false })).toBe("one");
  });

  it("reads a revocation whose content was removed as naming no key", () => {
    const removed = { id: "key-revocation:gone", recorded: "2026-12-20T00:00:00Z" };
    expect(keyCount({ data: [{}], isError: false }, { data: [removed as never], isError: false })).toBe("more");
  });

  it("reads a failed read of either as unread, never as one key, even past a list it read before", () => {
    expect(keyCount({ isError: true }, none)).toBe("unread");
    expect(keyCount({ data: [], isError: true }, none)).toBe("unread");
    expect(keyCount({ data: [{}], isError: false }, { isError: true })).toBe("unread");
  });

  it("reads a list with nothing besides the sign-up key as one key, whatever the revocations read says", () => {
    expect(keyCount({ data: [], isError: false }, { isError: true })).toBe("one");
    expect(keyCount({ data: [], isError: false }, { isError: false })).toBe("one");
  });

  it("claims nothing while either read loads", () => {
    expect(keyCount({ isError: false }, none)).toBeUndefined();
    expect(keyCount({ data: [{}], isError: false }, { isError: false })).toBeUndefined();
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
