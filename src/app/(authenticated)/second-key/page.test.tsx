import { ApiError } from "@metacensus/library-api";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import { type Passkey, PasskeyError, registerPasskey } from "@/lib/passkey";
import { signWith } from "@/lib/passkeySigner";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { gateKeys, keysQuery } from "@/lib/secondKey";
import { router } from "@/router";
import { badgesOn } from "@/test/badges";
import { ENROL_SIGNATURES, enrolSecondKey, secondKeyNotice } from "./page";

vi.mock("@/lib/passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkey")>()),
  registerPasskey: vi.fn(),
}));
vi.mock("@/lib/passkeySigner", () => ({ passkeySigner: vi.fn(), signWith: vi.fn() }));

const self = { id: "user:1", name: "Ada", email: "ada@example.com", country: "GB" };
const created: Passkey = { credentialId: new Uint8Array([1, 2, 3]).buffer, publicKey: "new-public-key", otherDevice: true };
const possession = { keyId: "new-key", time: "2026-01-01T00:00:00Z" };
const sign = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  vi.mocked(registerPasskey).mockResolvedValue(created);
  sign.mockResolvedValue({ interpretation: {}, signature: possession });
  vi.mocked(signWith).mockReturnValue(sign);
});

const keys = (items: number) => Array.from({ length: items }, (_, i) => ({ id: `key:${i}` }));
const listing = (items: number) => vi.spyOn(apiClient, "listKeys").mockResolvedValue(keys(items) as never);

describe("enrolSecondKey", () => {
  const stages: string[] = [];
  beforeEach(() => {
    stages.length = 0;
    vi.spyOn(apiClient, "createKey").mockResolvedValue({} as never);
  });

  it("creates the key on another device, has it sign possession, and has this device sign CreateKey", async () => {
    const list = listing(0);
    await gateKeys("/topics").catch(() => {});
    vi.mocked(apiClient.createKey).mockImplementation(async () => {
      list.mockResolvedValue(keys(1) as never);
      return {} as never;
    });

    await enrolSecondKey({}, self, (stage) => stages.push(stage));

    expect(registerPasskey).toHaveBeenCalledWith({ name: "Ada", email: "ada@example.com" }, "cross-platform");
    const content = { publicKey: "new-public-key", credentialId: "AQID", userId: "user:1" };
    expect(signWith).toHaveBeenCalledWith(created);
    expect(sign).toHaveBeenCalledWith(content, "metacensus.v1.Key");
    expect(apiClient.createKey).toHaveBeenCalledWith({ content, possession });
    expect(stages).toEqual(["create", "possession", "confirm"]);
    // The possession and CreateKey are the two signatures; creating the passkey signs nothing.
    expect(sign).toHaveBeenCalledTimes(1);
    expect(apiClient.createKey).toHaveBeenCalledTimes(1);
    expect(sign.mock.calls.length + vi.mocked(apiClient.createKey).mock.calls.length).toBe(ENROL_SIGNATURES);
    await expect(gateKeys("/second-key")).rejects.toMatchObject({ options: { to: "/dashboard" } });
  });

  it("continues when CreateKey is refused or its answer lost but ListKeys then lists a key", async () => {
    const list = listing(0);
    await queryClient.ensureQueryData(keysQuery);
    vi.mocked(apiClient.createKey).mockImplementation(async () => {
      list.mockResolvedValue(keys(1) as never);
      throw new ApiError("POST", "/self/key", 500, "lost");
    });

    await expect(enrolSecondKey({}, self, () => {})).resolves.toBeUndefined();
    await expect(gateKeys("/second-key")).rejects.toMatchObject({ options: { to: "/dashboard" } });
  });

  it("throws the refusal when ListKeys still lists no key", async () => {
    listing(0);
    const refused = new ApiError("POST", "/self/key", 409, "no");
    vi.mocked(apiClient.createKey).mockRejectedValue(refused);

    await expect(enrolSecondKey({}, self, () => {})).rejects.toBe(refused);
  });

  it("keeps the new passkey for a retry after a prompt fails, and never stores it", async () => {
    const cancelled = new PasskeyError("cancelled");
    sign.mockRejectedValueOnce(cancelled);
    const pending = {};

    await expect(enrolSecondKey(pending, self, () => {})).rejects.toBe(cancelled);
    await enrolSecondKey(pending, self, () => {});

    expect(registerPasskey).toHaveBeenCalledOnce();
    expect(apiClient.createKey).toHaveBeenCalledOnce();
  });
});

describe("secondKeyNotice", () => {
  it("names the reason a passkey prompt failed and the device it was asking", () => {
    expect(secondKeyNotice(new PasskeyError("cancelled"), "possession")).toContain("didn't finish");
    expect(secondKeyNotice(new PasskeyError("cancelled"), "possession")).toContain("phone or security key");
    expect(secondKeyNotice(new PasskeyError("failed"), "confirm")).toContain("this device");
    expect(secondKeyNotice(new PasskeyError("failed"), "confirm", true)).toContain("device holding your account's key");
  });

  it("says the account could not take the key when the API refuses it", () => {
    expect(secondKeyNotice(new Error("nope"), "confirm")).toContain("couldn't add");
  });
});

describe(routes.app.secondKey, () => {
  it("offers a phone through device link beside the passkey on another device", async () => {
    vi.spyOn(apiClient, "resume").mockResolvedValue(true);
    vi.spyOn(apiClient, "listKeys").mockResolvedValue([] as never);
    router.update({ ...router.options, history: createMemoryHistory({ initialEntries: [routes.app.secondKey] }) });
    await router.load();

    const html = renderToString(<RouterProvider router={router} />);

    expect(html).toContain("Add a second key.");
    expect(html).toContain("Use your phone");
    expect(html).toContain("Add a key on another device");
    expect(badgesOn(html, "Add a key on another device")).toBe(ENROL_SIGNATURES);
    expect(html).toMatch(/aria-expanded="false"[^>]*aria-controls="use-your-phone"|aria-controls="use-your-phone"[^>]*aria-expanded="false"/);
  });
});
