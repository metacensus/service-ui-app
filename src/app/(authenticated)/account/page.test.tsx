import { encodeBase64 } from "@metacensus/library-api";
import { authenticatorData, FLAG_BE, FLAG_BS, FLAG_UP, FLAG_UV } from "@metacensus/library-api/signing";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { signer } from "@/features/protection/fixtures";
import { apiClient } from "@/lib/apiClient";
import { keysQuery, revocationsQuery } from "@/lib/keys";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { noKeyWords, otherDeviceWords } from "@/components/shared/SignedWrite";
import { router } from "@/router";
import { badgesOn } from "@/test/badges";
import { selfQuery } from "@/hooks/queries";

import { ENROL_SIGNATURES } from "./AddKey";
import { endings, KeyList, sentToAdd } from "./Keys";
import { custodyOf, readSignedKeys, signedKeysQuery, thisDeviceQuery } from "./queries";

const self = { id: "u1", name: "Ada Lovelace", email: "ada@example.com", country: "GB", recorded: "2026-01-02T00:00:00Z" };
const listed = [
  { id: "key:1", publicKey: "pk-1", credentialId: "AQID", userId: "u1", recorded: "2026-02-03T00:00:00Z" },
];

async function render(keys: unknown[] | Error) {
  vi.spyOn(apiClient, "resume").mockResolvedValue(true);
  vi.spyOn(apiClient, "getSelf").mockResolvedValue(self as never);
  const list = vi.spyOn(apiClient, "listKeys");
  if (keys instanceof Error) list.mockRejectedValue(keys);
  else list.mockResolvedValue(keys as never);
  queryClient.setQueryData(selfQuery.queryKey, self);
  router.update({ ...router.options, history: createMemoryHistory({ initialEntries: [routes.app.account] }) });
  await router.load();
  return renderToString(<RouterProvider router={router} />);
}

beforeEach(() => {
  vi.restoreAllMocks();
  queryClient.clear();
});

describe(routes.app.account, () => {
  it("holds the member's details, keys, signing and log out, in one column", async () => {
    const html = await render(listed);

    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    const headings = [...main.matchAll(/<h[23][^>]*>([^<]*)</g)].map((match) => match[1]);
    expect(headings).toEqual(["You", "Keys", "Add another key", "Signing on this session", "Session"]);
    expect(html).toContain("Ada Lovelace");
    expect(html).toContain("ada@example.com");
    expect(html).toContain("United Kingdom");
    expect(html).toContain("2 Jan 2026");
    expect(html).toContain('id="keys"');
    expect(html).toContain("Log out");
  });

  it("with one key opens Keys on the caution and the add-a-key buttons, which sign twice", async () => {
    const html = await render([]);

    expect(html).toContain("Your account holds one key. If the device holding it is lost, so is the account.");
    expect(html).toContain("1 key");
    expect(html).toContain("Add a second key");
    expect(html).toContain("Use your phone");
    expect(badgesOn(html, "Add a key on another device")).toBe(ENROL_SIGNATURES);
    expect(html).toMatch(/aria-expanded="false"[^>]*aria-controls="use-your-phone"|aria-controls="use-your-phone"[^>]*aria-expanded="false"/);
  });

  it("with three live keys offers Revoke on each, naming the key it revokes", async () => {
    const three = [...listed, { id: "key:2", publicKey: "pk-2", credentialId: "BAUG", userId: "u1", recorded: "2026-03-04T00:00:00Z" }];
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: { "key:1": "kid-1", "key:2": "kid-2" } }, custody: { listed: {} } });
    queryClient.setQueryData(revocationsQuery.queryKey, []);
    const html = await render(three);

    expect(html.match(/>Revoke</g)).toHaveLength(3);
    expect(html).toContain('aria-label="Revoke the sign-up passkey made 2 Jan 2026"');
    expect(html).toContain('aria-label="Revoke the added passkey made 4 Mar 2026"');
  });

  it("names the Revoke of this device's key as on this device", async () => {
    const three = [...listed, { id: "key:2", publicKey: "pk-2", credentialId: "BAUG", userId: "u1", recorded: "2026-03-04T00:00:00Z" }];
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: { "key:1": "kid-1", "key:2": "kid-2" } }, custody: { listed: {} } });
    queryClient.setQueryData(revocationsQuery.queryKey, []);
    queryClient.setQueryData(thisDeviceQuery.queryKey, { signUp: false, publicKey: "pk-2" });
    const html = await render(three);

    expect(html).toContain('aria-label="Revoke the added passkey made 4 Mar 2026 on this device"');
    expect(html).toContain('aria-label="Revoke the sign-up passkey made 2 Jan 2026"');
  });

  it("with two live keys offers no Revoke", async () => {
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: { "key:1": "kid-1" } }, custody: { listed: {} } });
    queryClient.setQueryData(revocationsQuery.queryKey, []);
    const html = await render(listed);

    expect(html).not.toContain(">Revoke<");
  });

  it("with two keys lists them, dated, under a count, and adds another beneath", async () => {
    const html = await render(listed);

    expect(html).toContain("2 keys");
    expect(html).toContain("Sign-up passkey");
    expect(html).toContain("Made 2 Jan 2026");
    expect(html).toContain("Added passkey");
    expect(html).toContain("Made 3 Feb 2026");
    expect(html).not.toContain("Your account holds one key");
    expect(html).toContain("Add a key on another device");
  });
});

describe("KeyList", () => {
  it("marks the key this session signs with, the sign-up key or a listed one", () => {
    const signUp = renderToString(<KeyList signedUp={self.recorded} listed={listed as never} failed={false} device={{ signUp: true, publicKey: "pk-0" }} />);
    expect(signUp.match(/This device/g)).toHaveLength(1);
    expect(signUp.indexOf("This device")).toBeLessThan(signUp.indexOf("Added passkey"));

    const added = renderToString(<KeyList signedUp={self.recorded} listed={listed as never} failed={false} device={{ signUp: false, publicKey: "pk-1" }} />);
    expect(added.match(/This device/g)).toHaveLength(1);
    expect(added.indexOf("This device")).toBeGreaterThan(added.indexOf("Added passkey"));
  });

  it("says a list that failed apart from one that holds none", () => {
    const failed = renderToString(<KeyList signedUp={self.recorded} failed device={null} />);
    expect(failed).toContain("We couldn&#x27;t check which keys your account holds.");
    expect(failed).not.toMatch(/\d keys?</);

    const none = renderToString(<KeyList signedUp={self.recorded} listed={[]} failed={false} device={null} />);
    expect(none).not.toContain("couldn&#x27;t check");
    expect(none).toContain("1 key");
  });

  it("marks none when this session holds no key", () => {
    const html = renderToString(<KeyList signedUp={self.recorded} listed={[]} failed={false} device={null} />);
    expect(html).not.toContain("This device");
  });
});

describe("the signing section's words", () => {
  it("names a session with no key and one signing from another device", () => {
    expect(noKeyWords).toContain("Sign in again");
    expect(otherDeviceWords).toContain("Another device");
  });
});

describe("sentToAdd", () => {
  it("is an empty list, or a failed read when the gate carried a return path", () => {
    expect(sentToAdd({ data: [], isError: false }, false)).toBe(true);
    expect(sentToAdd({ isError: true }, true)).toBe(true);
  });

  it("is not a failed read the member opened the page on, so a Check again that lists keys stays", () => {
    expect(sentToAdd({ isError: true }, false)).toBe(false);
    expect(sentToAdd({ data: [{}], isError: false }, false)).toBe(false);
  });
});

const UP_UV = FLAG_UP | FLAG_UV;
const dataWith = async (flags: number) => encodeBase64(await authenticatorData("example.com", flags), true);
const signature = async (keyId: string, flags: number, time = "2026-12-01T09:00:00Z") => ({
  keyId,
  time,
  assertion: { authenticatorData: await dataWith(flags), clientDataJson: "" },
});

describe("a key's row", () => {
  it("leads with its kind, then custody, then the date", () => {
    const html = renderToString(
      <KeyList signedUp={self.recorded} listed={listed as never} failed={false} device={null} signed={{ ids: { listed: {} }, custody: { signUp: "Synced", listed: { "key:1": "One device only" } } }} />
    );
    expect(html.indexOf("Sign-up passkey")).toBeLessThan(html.indexOf("Synced"));
    expect(html.indexOf("Synced")).toBeLessThan(html.indexOf("Made 2 Jan 2026"));
    expect(html.indexOf("Added passkey")).toBeLessThan(html.indexOf("One device only"));
    expect(html.indexOf("One device only")).toBeLessThan(html.indexOf("Made 3 Feb 2026"));
  });

  it("states no custody where none is known", () => {
    const html = renderToString(<KeyList signedUp={self.recorded} listed={listed as never} failed={false} device={null} />);
    expect(html).not.toMatch(/Synced|One device only/);
  });

  it("words a missing date as a record with none", () => {
    const html = renderToString(<KeyList signedUp={undefined} listed={[]} failed={false} device={null} />);
    expect(html).toContain("Not recorded");
    expect(html).not.toContain("Made");
  });

  it("words each flag combination from byte 32 of the authenticator data", async () => {
    expect(custodyOf(await dataWith(UP_UV | FLAG_BE | FLAG_BS))).toBe("Synced");
    expect(custodyOf(await dataWith(UP_UV | FLAG_BE))).toBe("Not yet synced");
    expect(custodyOf(await dataWith(UP_UV))).toBe("One device only");
  });

  it("states no custody from authenticator data too short to hold flags", () => {
    expect(custodyOf(encodeBase64(new Uint8Array(32), true))).toBeUndefined();
  });
});

describe("custody when the signatures cannot be read", () => {
  it("rejects the query, which the list never waits on", async () => {
    vi.spyOn(apiClient, "listKeysSigned").mockResolvedValue([]);
    vi.spyOn(apiClient, "getSelfSigned").mockRejectedValue(new Error("down"));
    await expect(readSignedKeys()).rejects.toThrow("down");

    vi.spyOn(apiClient, "getSelfSigned").mockResolvedValue({} as never);
    vi.spyOn(apiClient, "listKeysSigned").mockRejectedValue(new Error("down"));
    await expect(readSignedKeys()).rejects.toThrow("down");
  });

  it("leaves the rows and the count as they are", () => {
    const html = renderToString(<KeyList signedUp={self.recorded} listed={listed as never} failed={false} device={null} signed={undefined} />);
    expect(html).toContain("2 keys");
    expect(html).toContain("Sign-up passkey");
    expect(html).toContain("Added passkey");
  });
});

describe("signedKeysQuery", () => {
  it("sits under keysQuery's key, so its invalidations reach it", () => {
    expect(signedKeysQuery.queryKey.slice(0, keysQuery.queryKey.length)).toEqual(keysQuery.queryKey);
  });
});

describe("readSignedKeys", () => {
  let signers: Awaited<ReturnType<typeof signer>>[];

  beforeAll(async () => {
    signers = await Promise.all([signer(), signer(), signer(), signer()]);
  });

  it("takes the sign-up key's from /self and an added key's only from the later key it vouched for", async () => {
    const [signUp, first, second] = signers;
    vi.spyOn(apiClient, "getSelfSigned").mockResolvedValue({ userSignature: await signature(signUp.keyId, UP_UV | FLAG_BE | FLAG_BS) } as never);
    vi.spyOn(apiClient, "listKeysSigned").mockResolvedValue([
      { id: "key:1", content: { publicKey: first.publicKey }, userSignature: await signature(signUp.keyId, UP_UV | FLAG_BE | FLAG_BS) },
      { id: "key:2", content: { publicKey: second.publicKey }, userSignature: await signature(first.keyId, UP_UV) },
    ] as never);

    expect((await readSignedKeys()).custody).toEqual({ signUp: "Synced", listed: { "key:1": "One device only" } });
  });

  it("takes a key's custody from the newest signature it made, whatever the list order", async () => {
    const [signUp, first, second, third] = signers;
    vi.spyOn(apiClient, "getSelfSigned").mockResolvedValue({ userSignature: await signature(signUp.keyId, UP_UV | FLAG_BE | FLAG_BS, "2026-01-01T00:00:00Z") } as never);
    vi.spyOn(apiClient, "listKeysSigned").mockResolvedValue([
      { id: "key:3", content: { publicKey: third.publicKey }, userSignature: await signature(first.keyId, UP_UV | FLAG_BE, "2026-03-01T00:00:00Z") },
      { id: "key:1", content: { publicKey: first.publicKey }, userSignature: await signature(signUp.keyId, UP_UV | FLAG_BE, "2026-02-01T00:00:00Z") },
      { id: "key:2", content: { publicKey: second.publicKey }, userSignature: await signature(first.keyId, UP_UV | FLAG_BE | FLAG_BS, "2026-02-01T00:00:00Z") },
    ] as never);

    // The sign-up key's newest signature is the later, unsynced one; the first key's is its newest, unsynced too.
    expect((await readSignedKeys()).custody).toEqual({ signUp: "Not yet synced", listed: { "key:1": "Not yet synced" } });
  });

  it("loses only the row of a key that will not decode", async () => {
    const [signUp, first, second] = signers;
    vi.spyOn(apiClient, "getSelfSigned").mockResolvedValue({ userSignature: await signature(signUp.keyId, UP_UV) } as never);
    vi.spyOn(apiClient, "listKeysSigned").mockResolvedValue([
      { id: "key:bad", content: { publicKey: "not a key" }, userSignature: await signature(signUp.keyId, UP_UV) },
      { id: "key:1", content: { publicKey: first.publicKey }, userSignature: await signature(signUp.keyId, UP_UV) },
      { id: "key:2", content: { publicKey: second.publicKey }, userSignature: await signature(first.keyId, UP_UV | FLAG_BE) },
    ] as never);

    expect((await readSignedKeys()).custody).toEqual({ signUp: "One device only", listed: { "key:1": "Not yet synced" } });
  });

  it("names each key by the id its signatures carry, and none for a record that will not decode", async () => {
    const [signUp, first] = signers;
    vi.spyOn(apiClient, "getSelfSigned").mockResolvedValue({ userSignature: await signature(signUp.keyId, UP_UV) } as never);
    vi.spyOn(apiClient, "listKeysSigned").mockResolvedValue([
      { id: "key:bad", content: { publicKey: "not a key" }, userSignature: await signature(signUp.keyId, UP_UV) },
      { id: "key:1", content: { publicKey: first.publicKey }, userSignature: await signature(signUp.keyId, UP_UV) },
    ] as never);

    expect((await readSignedKeys()).ids).toEqual({ signUp: signUp.keyId, listed: { "key:1": first.keyId } });
  });
});

const revocation = (keyIds: string[], recorded = "2026-12-20T00:00:00Z") => ({ id: `key-revocation:${keyIds[0]}`, recorded, keyIds, userId: "u1" });

describe("endings", () => {
  it("offers Revoke on each live key while three or more are live, and on none with two", () => {
    expect(endings(["a", "b", "c"], [])).toEqual(Array(3).fill({ revoked: false, revocable: true }));
    expect(endings(["a", "b"], [])).toEqual(Array(2).fill({ revoked: false, revocable: false }));
    expect(endings(["a", "b", "c", "d"], [revocation(["d"])]).map((row) => row.revoked || row.revocable)).toEqual([true, true, true, true]);
    expect(endings(["a", "b", "c"], [revocation(["c"])])).toEqual([
      { revoked: false, revocable: false },
      { revoked: false, revocable: false },
      { revoked: true, on: "2026-12-20T00:00:00Z" },
    ]);
  });

  it("marks a revoked key with its revocation's date, whichever revocation named it", () => {
    expect(endings(["a", "b", "c"], [revocation(["x"], "2026-12-01T00:00:00Z"), revocation(["b", "c"])]).slice(1)).toEqual([
      { revoked: true, on: "2026-12-20T00:00:00Z" },
      { revoked: true, on: "2026-12-20T00:00:00Z" },
    ]);
  });

  it("offers none while the revocations are unread, nor on a key whose id is unread, which counts as not live", () => {
    expect(endings(["a", "b", "c"], undefined).some((row) => !row.revoked && row.revocable)).toBe(false);
    expect(endings([undefined, "b", "c"], []).some((row) => !row.revoked && row.revocable)).toBe(false);
    expect(endings([undefined, "b", "c", "d"], [])).toEqual([
      { revoked: false, revocable: false },
      { revoked: false, revocable: true },
      { revoked: false, revocable: true },
      { revoked: false, revocable: true },
    ]);
  });

  it("reads a revocation whose content was removed as naming no key", () => {
    const removed = { id: "key-revocation:gone", recorded: "2026-12-20T00:00:00Z" };
    expect(endings(["a", "b", "c"], [removed as never])).toEqual(Array(3).fill({ revoked: false, revocable: true }));
  });
});

describe("a revoked key's row", () => {
  it("stays listed, marked Revoked with its date, and the count says how many are", () => {
    const html = renderToString(
      <KeyList
        signedUp={self.recorded}
        listed={listed as never}
        failed={false}
        device={null}
        signed={{ ids: { signUp: "kid-0", listed: { "key:1": "kid-1" } }, custody: { listed: {} } }}
        revocations={[revocation(["kid-1"])] as never}
      />
    );
    expect(html).toContain("2 keys, 1 revoked");
    expect(html.match(/Revoked</g)).toHaveLength(1);
    expect(html.indexOf("Revoked<")).toBeGreaterThan(html.indexOf("Added passkey"));
    expect(html).toContain("Made 3 Feb 2026 · Revoked 20 Dec 2026");
    expect(html).not.toContain(">Revoke<");
  });
});
