import { apiPrefix as api, type KeyRevocationSigned, type KeySigned } from "@metacensus/library-api";
import { encodePublicKey, generateKeyPair, keyId } from "@metacensus/library-api/signing";
import type { Page } from "@playwright/test";
import { axe, expect, json, registerPasskey, settled, signUp, test } from "./app";

test.use({ signedIn: false, tolerated: [`${api}/self/key-revocation`] });

/** Where the screenshots of each state go, when a person asks for them. */
const shots = process.env.ACCOUNT_SHOTS;
const shoot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) : undefined);

/** `count` added keys, each with a real public key so the page can name it by its key id. */
async function addedKeys(count: number) {
  return Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const { publicKey } = await generateKeyPair();
      const record: KeySigned = {
        id: `key:${index + 1}`,
        recorded: `2026-0${index + 2}-03T00:00:00Z`,
        content: { publicKey: await encodePublicKey(publicKey), credentialId: "AQID", userId: "u1" },
      };
      return { record, keyId: await keyId(publicKey) };
    })
  );
}

/**
 * Signs up, then serves `count` added keys and the revocations of `revoked`, a revocation's POST answered `refuse`'s
 * way when given. Returns the sign-up key's id, the added keys' ids, and the revocations posted.
 */
async function account(page: Page, count: number, { revoked = [] as number[], refuse = undefined as { status: number; code: string } | undefined } = {}) {
  let signUpKey = "";
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === `${api}/signup`) signUpKey = request.postDataJSON().userSignature.keyId;
  });
  await signUp(page);
  const added = await addedKeys(count);
  await page.route(`**${api}/self/key`, (route) => route.fulfill(json({ items: added.map((key) => key.record) })));
  const revocations: KeyRevocationSigned[] = revoked.map((index) => ({
    id: `key-revocation:${index}`,
    recorded: "2026-12-20T00:00:00Z",
    content: { keyIds: [added[index]!.keyId], userId: "u1" },
  }));
  const posted: unknown[] = [];
  await page.route(`**${api}/self/key-revocation`, (route) => {
    if (route.request().method() !== "POST") return route.fulfill(json({ items: revocations }));
    posted.push(route.request().postDataJSON());
    if (refuse) {
      // As a 409 says: the revocations changed under the page, here another device's revocation of the last added key.
      revocations.push({ id: "key-revocation:other", recorded: "2026-12-24T00:00:00Z", content: { keyIds: [added.at(-1)!.keyId], userId: "u1" } });
      return route.fulfill({ status: refuse.status, ...json({ error: refuse.code, code: refuse.code }) });
    }
    return route.fulfill(json({ id: "key-revocation:new", recorded: "2026-12-25T00:00:00Z", ...route.request().postDataJSON() }));
  });
  await page.goto("/account");
  return { signUpKey: () => signUpKey, added, posted };
}

test("with three live keys each offers Revoke, whose confirm signs a revocation and logs the member out", async ({ context, page }) => {
  await registerPasskey(context, page);
  const { signUpKey, posted } = await account(page, 2);
  const calls: string[] = [];
  page.on("request", (request) => calls.push(new URL(request.url()).pathname));

  const keys = page.getByRole("main").locator("#keys");
  await expect(keys.getByText("3 keys")).toBeVisible();
  await expect(keys.getByRole("button", { name: /^Revoke the / })).toHaveCount(3);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await shoot(page, "1-three-live");

  // Cancel leaves everything as it was, and focus returns to the row's Revoke.
  const revoke = keys.getByRole("button", { name: "Revoke the sign-up passkey made 1 Jan 2026 on this device" });
  await revoke.click();
  const dialog = page.getByRole("alertdialog", { name: "Revoke this passkey?" });
  await expect(dialog).toHaveAccessibleDescription(/^The sign-up passkey made 1 Jan 2026 on this device will no longer sign in or sign anything\./);
  await expect(dialog).toContainText("Every device signed in to your account is signed out, this one included.");
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await shoot(page, "2-confirm");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(revoke).toBeFocused();
  expect(posted).toEqual([]);

  await revoke.click();
  await dialog.getByRole("button", { name: "Revoke passkey" }).click();
  await expect(page).toHaveURL(/\/log-in$/);
  expect(posted).toHaveLength(1);
  const sent = posted[0] as { content: { keyIds: string[]; userId: string; suspectSince?: string }; userSignature?: { keyId: string } };
  expect(sent.content).toEqual({ keyIds: [signUpKey()], userId: "u1" });
  expect(sent.userSignature?.keyId).toBe(signUpKey());
  expect(calls).toContain(`${api}/logout`);
});

test("with two live keys none offers Revoke", async ({ context, page }) => {
  await registerPasskey(context, page);
  await account(page, 1);

  const keys = page.getByRole("main").locator("#keys");
  await expect(keys.getByText("2 keys")).toBeVisible();
  await expect(keys.getByText("Added passkey")).toBeVisible();
  await expect(keys.getByRole("button", { name: /^Revoke/ })).toHaveCount(0);
  await shoot(page, "3-two-live");
});

test("a revoked key stays listed, marked with its date, with no action, and counts no longer live", async ({ context, page }) => {
  await registerPasskey(context, page);
  await account(page, 2, { revoked: [1] });

  const keys = page.getByRole("main").locator("#keys");
  await expect(keys.getByText("3 keys, 1 revoked")).toBeVisible();
  const row = keys.getByRole("listitem").filter({ hasText: "Revoked" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Made 3 Mar 2026 · Revoked 20 Dec 2026");
  await expect(row.getByRole("button")).toHaveCount(0);
  // Two live keys are left, so none offers Revoke.
  await expect(keys.getByRole("button", { name: /^Revoke/ })).toHaveCount(0);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await shoot(page, "4-revoked");
});

test("a revocation the server refuses for leaving too few keys says so, keeps the member signed in, and reads the list again on close", async ({ context, page }) => {
  await registerPasskey(context, page);
  const { posted } = await account(page, 2, { refuse: { status: 409, code: "too_few_keys" } });

  const keys = page.getByRole("main").locator("#keys");
  await keys.getByRole("button", { name: "Revoke the added passkey made 3 Feb 2026" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Revoke this passkey?" });
  await dialog.getByRole("button", { name: "Revoke passkey" }).click();
  const refused = dialog.getByRole("alert");
  await expect(refused).toHaveText("Your account keeps at least 2 live keys, so this passkey was not revoked.");
  // The list is read again only once the dialog closes, so the message stays readable.
  await expect(keys.getByText("3 keys", { exact: true })).toBeVisible();
  expect(posted).toHaveLength(1);
  await expect(page).toHaveURL(/\/account$/);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await shoot(page, "5-refused");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(keys.getByText("3 keys, 1 revoked")).toBeVisible();
  await expect(keys.getByRole("button", { name: /^Revoke/ })).toHaveCount(0);
});
