import { ApiError } from "@metacensus/library-api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { keysNeedAttention } from "@/hooks/useCanSign";
import { gateKeys } from "./keys";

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
    await gateKeys("/contributors");
    expect(list).toHaveBeenCalledOnce();
  });

  it("carries the page it was asked for, with its search and hash", async () => {
    listing(0);
    await expect(gateKeys("/device/approve", "/device/approve#BCDFGHJK")).rejects.toMatchObject(
      toKeys("/device/approve#BCDFGHJK")
    );
  });
});

describe("keysNeedAttention", () => {
  const read = (data?: unknown[], isError = false) => ({ data, isError });

  it("is true for an account listing no key, a list that cannot be read, or a session that cannot sign", () => {
    expect(keysNeedAttention(read([]), true)).toBe(true);
    expect(keysNeedAttention(read(undefined, true), true)).toBe(true);
    expect(keysNeedAttention(read([{}]), false)).toBe(true);
  });

  it("is false with a listed key and a session that signs, and while the reads are under way", () => {
    expect(keysNeedAttention(read([{}]), true)).toBe(false);
    expect(keysNeedAttention(read(), undefined)).toBe(false);
  });
});
