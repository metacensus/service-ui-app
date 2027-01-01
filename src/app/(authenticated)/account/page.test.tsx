import { encodeBase64 } from "@metacensus/library-api";
import { authenticatorData, FLAG_BE, FLAG_BS, FLAG_UP, FLAG_UV } from "@metacensus/library-api/signing";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { signer } from "@/features/protection/fixtures";
import { apiClient } from "@/lib/apiClient";
import { credentialsQuery, keysQuery, revocationsQuery } from "@/lib/keys";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { noKeyWords, otherDeviceWords } from "@/components/shared/SignedWrite";
import { router } from "@/router";
import { selfQuery } from "@/hooks/queries";

import { endings, KeyList } from "./Keys";
import { custodyOf, readSignedKeys, signedKeysQuery, thisDeviceQuery } from "./queries";

const self = { id: "u1", name: "Ada Lovelace", email: "ada@example.com", country: "GB", recorded: "2026-01-02T00:00:00Z" };
const listed = [
  { id: "key:1", publicKey: "pk-1", credentialId: "AQID", userId: "u1", recorded: "2026-02-03T00:00:00Z" },
];
const revocation = (keyIds: string[], recorded = "2026-12-20T00:00:00Z") => ({ id: `key-revocation:${keyIds[0]}`, recorded, keyIds, userId: "u1" });
/** What `ListCredentials` answers for `count` live keys; `render` serves the sign-up key and each listed one unless a test set it. */
const live = (count: number) => ({
  items: Array.from({ length: count }, (_, index) => ({ credentialId: `c${index}`, keyId: `kid-${index}` })),
  userHandle: "dXNlcg",
});

async function render(keys: unknown[] | Error) {
  vi.spyOn(apiClient, "resume").mockResolvedValue(true);
  vi.spyOn(apiClient, "getSelf").mockResolvedValue(self as never);
  const list = vi.spyOn(apiClient, "listKeys");
  if (keys instanceof Error) list.mockRejectedValue(keys);
  else list.mockResolvedValue(keys as never);
  queryClient.setQueryData(selfQuery.queryKey, self);
  if (!queryClient.getQueryData(revocationsQuery.queryKey)) queryClient.setQueryData(revocationsQuery.queryKey, []);
  if (!queryClient.getQueryData(credentialsQuery.queryKey)) queryClient.setQueryData(credentialsQuery.queryKey, live(keys instanceof Error ? 1 : keys.length + 1));
  await queryClient.prefetchQuery(keysQuery);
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

  it("with one key opens Keys on a standing note above the keys, and the button that opens the add-a-key dialog", async () => {
    const html = await render([]);

    const note = html.indexOf("Your account holds one key");
    expect(note).toBeGreaterThan(html.indexOf('id="keys-heading"'));
    expect(note).toBeLessThan(html.indexOf("Sign-up passkey"));
    expect(html).toContain("If you lose it, you can&#x27;t log in. Add a second key to keep your account.");
    expect(html).toContain("1 key");
    expect(html).toContain("Add a second key");
    expect(html).toContain(">Add a key<");
  });

  it("with three live keys offers Remove on each, naming the key it removes", async () => {
    const three = [...listed, { id: "key:2", publicKey: "pk-2", credentialId: "BAUG", userId: "u1", recorded: "2026-03-04T00:00:00Z" }];
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: { "key:1": "kid-1", "key:2": "kid-2" } }, custody: { listed: {} } });
    const html = await render(three);

    expect(html.match(/>Remove</g)).toHaveLength(3);
    expect(html).toContain('aria-label="Remove the sign-up passkey made 2 Jan 2026"');
    expect(html).toContain('aria-label="Remove the added passkey made 4 Mar 2026"');
  });

  it("names the Remove of this device's key as on this device", async () => {
    const three = [...listed, { id: "key:2", publicKey: "pk-2", credentialId: "BAUG", userId: "u1", recorded: "2026-03-04T00:00:00Z" }];
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: { "key:1": "kid-1", "key:2": "kid-2" } }, custody: { listed: {} } });
    queryClient.setQueryData(thisDeviceQuery.queryKey, { signUp: false, publicKey: "pk-2" });
    const html = await render(three);

    expect(html).toContain('aria-label="Remove the added passkey made 4 Mar 2026 on this device"');
    expect(html).toContain('aria-label="Remove the sign-up passkey made 2 Jan 2026"');
  });

  it("with two live keys offers Remove on each", async () => {
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: { "key:1": "kid-1" } }, custody: { listed: {} } });
    const html = await render(listed);

    expect(html.match(/>Remove</g)).toHaveLength(2);
  });

  it("with one live key offers no Remove", async () => {
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: {} }, custody: { listed: {} } });
    const html = await render([]);

    expect(html).not.toContain(">Remove<");
  });

  it("with two keys, one removed, opens Keys on the one-key note and offers no Remove", async () => {
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: { "key:1": "kid-1" } }, custody: { listed: {} } });
    queryClient.setQueryData(revocationsQuery.queryKey, [revocation(["kid-1"])]);
    queryClient.setQueryData(credentialsQuery.queryKey, live(1));
    const html = await render(listed);

    const note = html.indexOf("Your account holds one key");
    expect(note).toBeGreaterThan(html.indexOf('id="keys-heading"'));
    expect(note).toBeLessThan(html.indexOf("Sign-up passkey"));
    expect(html).toContain("2 keys, 1 removed");
    expect(html).not.toContain(">Remove<");
  });

  it("with two keys lists them, dated, under a count, and adds another beneath", async () => {
    const html = await render(listed);

    expect(html).toContain("2 keys");
    expect(html).toContain("Sign-up passkey");
    expect(html).toContain("Made 2 Jan 2026");
    expect(html).toContain("Added passkey");
    expect(html).toContain("Made 3 Feb 2026");
    expect(html).not.toContain("Your account holds one key");
    expect(html).toContain(">Add a key<");
  });

  it("lists the keys the server holds live, though a revocation whose content was removed names none", async () => {
    queryClient.setQueryData(signedKeysQuery.queryKey, { ids: { signUp: "kid-0", listed: { "key:1": "kid-1" } }, custody: { listed: {} } });
    queryClient.setQueryData(revocationsQuery.queryKey, [{ id: "key-revocation:gone", recorded: "2026-12-20T00:00:00Z" } as never]);
    queryClient.setQueryData(credentialsQuery.queryKey, live(1));
    const html = await render(listed);

    expect(html).toContain("Your account holds one key");
    expect(html).toContain("Add a second key");
    expect(html).toContain("2 keys, 1 removed");
    expect(html).not.toContain(">Remove<");
  });
});

describe("KeyList", () => {
  it("says beside the count that the live keys went unread, rather than listing none removed", () => {
    const html = renderToString(<KeyList signedUp={self.recorded} listed={listed as never} failed={false} liveFailed />);
    expect(html).toContain("2 keys. We couldn&#x27;t check which were removed.");
    expect(html).not.toContain("Removed");
  });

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

describe("endings", () => {
  it("offers Remove on each live key while two or more are live, and on none with one", () => {
    expect(endings(["a", "b", "c"], ["a", "b", "c"])).toEqual(Array(3).fill({ revoked: false, revocable: true, leavesOne: false }));
    expect(endings(["a", "b"], ["a", "b"])).toEqual(Array(2).fill({ revoked: false, revocable: true, leavesOne: true }));
    expect(endings(["a"], ["a"])).toEqual([{ revoked: false, revocable: false, leavesOne: false }]);
    expect(endings(["a", "b", "c"], ["a", "b"], [revocation(["c"])])).toEqual([
      { revoked: false, revocable: true, leavesOne: true },
      { revoked: false, revocable: true, leavesOne: true },
      { revoked: true, on: "2026-12-20T00:00:00Z" },
    ]);
    expect(endings(["a", "b"], ["a"], [revocation(["b"])])).toEqual([
      { revoked: false, revocable: false, leavesOne: false },
      { revoked: true, on: "2026-12-20T00:00:00Z" },
    ]);
  });

  it("marks a removed key with its revocation's date, whichever revocation named it", () => {
    expect(endings(["a", "b", "c"], ["a"], [revocation(["x"], "2026-12-01T00:00:00Z"), revocation(["b", "c"])]).slice(1)).toEqual([
      { revoked: true, on: "2026-12-20T00:00:00Z" },
      { revoked: true, on: "2026-12-20T00:00:00Z" },
    ]);
  });

  it("marks none removed and offers none while the live keys are unread, nor on a key whose id is unread", () => {
    expect(endings(["a", "b", "c"], undefined, [revocation(["c"])])).toEqual(Array(3).fill({ revoked: false, revocable: false, leavesOne: false }));
    expect(endings([undefined, "b", "c"], ["a", "b", "c"])).toEqual([
      { revoked: false, revocable: false, leavesOne: false },
      { revoked: false, revocable: true, leavesOne: false },
      { revoked: false, revocable: true, leavesOne: false },
    ]);
  });

  it("marks a key removed by the live keys alone, undated, when its revocation's content was removed", () => {
    const removed = { id: "key-revocation:gone", recorded: "2026-12-20T00:00:00Z" };
    expect(endings(["a", "b"], ["a"], [removed as never])).toEqual([
      { revoked: false, revocable: false, leavesOne: false },
      { revoked: true, on: undefined },
    ]);
  });
});

describe("a removed key's row", () => {
  it("stays listed, marked Removed with its date, and the count says how many are", () => {
    const html = renderToString(
      <KeyList
        signedUp={self.recorded}
        listed={listed as never}
        failed={false}
        device={null}
        signed={{ ids: { signUp: "kid-0", listed: { "key:1": "kid-1" } }, custody: { listed: {} } }}
        live={["kid-0"]}
        revocations={[revocation(["kid-1"])] as never}
      />
    );
    expect(html).toContain("2 keys, 1 removed");
    expect(html.match(/Removed</g)).toHaveLength(1);
    expect(html.indexOf("Removed<")).toBeGreaterThan(html.indexOf("Added passkey"));
    expect(html).toContain("Made 3 Feb 2026 · Removed 20 Dec 2026");
    expect(html).not.toContain(">Remove<");
  });
});
