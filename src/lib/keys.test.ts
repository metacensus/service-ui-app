import { ApiError } from "@metacensus/library-api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { accountOf, gateKeys } from "./keys";

const keys = (items: number) => Array.from({ length: items }, (_, i) => ({ id: `key:${i}` }));
const listing = (items: number) => vi.spyOn(apiClient, "listKeys").mockResolvedValue(keys(items) as never);

beforeEach(() => {
  vi.restoreAllMocks();
  queryClient.clear();
});

const toKeys = (redirect?: string) => ({
  options: { to: "/account", hash: "keys", ...(redirect ? { search: { redirect } } : {}) },
});

describe("gateKeys", () => {
  it("sends an account with no listed key from any page to the account's Keys section", async () => {
    listing(0);
    await expect(gateKeys("/topics")).rejects.toMatchObject(toKeys("/topics"));
  });

  it("lets the account page show to an account with no listed key", async () => {
    listing(0);
    await expect(gateKeys("/account")).resolves.toBeUndefined();
  });

  it("lets an account with a listed key show every page, the account page among them", async () => {
    listing(1);
    await expect(gateKeys("/account")).resolves.toBeUndefined();
    await expect(gateKeys("/topics")).resolves.toBeUndefined();
  });

  it("sends an account whose keys cannot be read to the Keys section, and lets the account page show", async () => {
    vi.spyOn(apiClient, "listKeys").mockRejectedValue(new ApiError("GET", "/self/key", 403, "no"));
    await expect(gateKeys("/topics")).rejects.toMatchObject(toKeys("/topics"));
    await expect(gateKeys("/account")).resolves.toBeUndefined();
  });

  it("reads the keys once across navigations", async () => {
    const list = listing(1);
    await gateKeys("/topics");
    await gateKeys("/dashboard");
    expect(list).toHaveBeenCalledOnce();
  });

  it("carries the page it was asked for, with its search and hash", async () => {
    listing(0);
    await expect(gateKeys("/device/approve", "/device/approve#BCDFGHJK")).rejects.toMatchObject(
      toKeys("/device/approve#BCDFGHJK")
    );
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
