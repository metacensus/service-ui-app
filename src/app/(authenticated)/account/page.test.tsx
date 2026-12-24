import { encodeBase64 } from "@metacensus/library-api";
import { authenticatorData, FLAG_BE, FLAG_BS, FLAG_UP, FLAG_UV } from "@metacensus/library-api/signing";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { noKeyWords, otherDeviceWords } from "@/components/shared/SignedWrite";
import { router } from "@/router";
import { badgesOn } from "@/test/badges";
import { ENROL_SIGNATURES } from "./AddKey";
import { custodyOf, KeyList, readCustodies, sentToAdd } from "./Keys";
import { signer } from "@/features/protection/fixtures";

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
  queryClient.setQueryData(["user-self"], self);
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
const signature = async (keyId: string, flags: number) => ({
  keyId,
  assertion: { authenticatorData: await dataWith(flags), clientDataJson: "" },
});

describe("a key's row", () => {
  it("leads with its kind, then custody, then the date on its own line", () => {
    const html = renderToString(
      <KeyList signedUp={self.recorded} listed={listed as never} failed={false} device={null} custody={{ signUp: "Synced", listed: { "key:1": "One device only" } }} />
    );
    expect(html.indexOf("Sign-up passkey")).toBeLessThan(html.indexOf("Synced"));
    expect(html.indexOf("Synced")).toBeLessThan(html.indexOf("Made 2 Jan 2026"));
    expect(html.indexOf("Added passkey")).toBeLessThan(html.indexOf("One device only"));
    expect(html.indexOf("One device only")).toBeLessThan(html.indexOf("Made 3 Feb 2026"));
  });

  it("states no custody where none is known, and a missing date in words", () => {
    const html = renderToString(<KeyList signedUp={undefined} listed={[{ ...listed[0], recorded: undefined }] as never} failed={false} device={null} />);
    expect(html).not.toMatch(/Synced|One device only/);
    expect(html.match(/Date not recorded/g)).toHaveLength(2);
  });

  it("words each flag combination from byte 32 of the authenticator data", async () => {
    expect(custodyOf(await dataWith(UP_UV | FLAG_BE | FLAG_BS))).toBe("Synced");
    expect(custodyOf(await dataWith(UP_UV | FLAG_BE))).toBe("Not yet synced");
    expect(custodyOf(await dataWith(UP_UV))).toBe("One device only");
  });
});

describe("readCustodies", () => {
  it("takes the sign-up key's from /self and an added key's only from the later key it vouched for", async () => {
    const [signUp, first, second] = await Promise.all([signer(), signer(), signer()]);
    vi.spyOn(apiClient, "getSelfSigned").mockResolvedValue({ userSignature: await signature(signUp.keyId, UP_UV | FLAG_BE | FLAG_BS) } as never);
    vi.spyOn(apiClient, "listKeysSigned").mockResolvedValue([
      // The sign-up key vouched for the first; the first, device-bound, vouched for the second.
      { id: "key:1", content: { publicKey: first.publicKey }, userSignature: await signature(signUp.keyId, UP_UV | FLAG_BE | FLAG_BS) },
      { id: "key:2", content: { publicKey: second.publicKey }, userSignature: await signature(first.keyId, UP_UV) },
    ] as never);

    expect(await readCustodies()).toEqual({ signUp: "Synced", listed: { "key:1": "One device only" } });
  });
});
