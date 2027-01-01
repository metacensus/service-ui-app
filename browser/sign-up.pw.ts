import { createHash, generateKeyPairSync } from "node:crypto";
import { apiPrefix as api, type KeyRequest, KeyRequest_State } from "@metacensus/library-api";
import { axe, backupTitle, expect, json, registerPasskey, test } from "./app";

const firefoxOnLinux = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";

let cdp: Awaited<ReturnType<typeof registerPasskey>>["cdp"];
let internal: string;

test.beforeEach(async ({ context, page }) => {
  ({ cdp, authenticatorId: internal } = await registerPasskey(context, page));
});

/**
 * A security key: it answers a cross-platform prompt, which this device's internal authenticator does not.
 * `holdsSignUp` gives it this device's credential from the start, as a keychain the two devices share would.
 * Otherwise it gains a copy once it creates a passkey: the prompt that confirms the new key asks for the sign-up
 * credential, and a key that lacks the credential a prompt asks for refuses the whole prompt. The copy sits under a
 * handle of its own, so it and the passkey created under the account's handle stand side by side.
 */
async function addSecurityKey(isUserVerified: boolean, { holdsSignUp = false } = {}) {
  const key = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "usb",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified,
      automaticPresenceSimulation: true,
    },
  });
  const [signUpKey] = (await cdp.send("WebAuthn.getCredentials", { authenticatorId: internal })).credentials;
  const add = (credential: typeof signUpKey) => cdp.send("WebAuthn.addCredential", { authenticatorId: key.authenticatorId, credential });
  if (holdsSignUp) await add(signUpKey);
  else
    cdp.on("WebAuthn.credentialAdded", ({ authenticatorId, credential }) => {
      if (authenticatorId === key.authenticatorId && credential.credentialId !== signUpKey.credentialId)
        void add({ ...signUpKey, userHandle: Buffer.from("copy").toString("base64") });
    });
  return { ...key, signUpKey };
}

async function fill(page: import("@playwright/test").Page) {
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Ada Lovelace");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("Country").selectOption("GB");
}

test.describe("with one key", () => {
  // A request reads absent, a 404 the browser logs, until the new device posts it and once it expires.
  test.use({ enrolled: false, tolerated: [/status of 404/] });

  test("signing up opens the add-a-key dialog titled to say why, Skip for now leaves the account page holding its note, and no page is closed to it", async ({
    page,
  }) => {
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();
    await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
    const dialog = page.getByRole("dialog", { name: backupTitle });
    await expect(dialog.getByRole("button", { name: /Use this browser/ })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /Use another device/ })).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);

    await dialog.getByRole("button", { name: "Skip for now" }).click();
    await expect(page).toHaveURL(/\/account#keys$/);
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
    await expect(page.getByText("Your account holds one key")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Add a second key" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add a key", exact: true })).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);

    // Document loads need a session to resume. Signing up is not a log-in, so the page it goes to carries no warning.
    await page.route(`**${api}/refresh`, (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ token: "t", expiresIn: 900, refreshToken: "" }) })
    );
    await page.goto("/topics");
    await expect(page).toHaveURL(/\/topics$/);
    // The header's name asks for a second key once the keys are read, so the warning would show by then.
    await expect(page.getByRole("banner").getByRole("button", { name: "Test User: add a second key" })).toBeVisible();
    await expect(page.getByText("Add a backup key")).toHaveCount(0);
  });

  test("another device joins by the link: the dialog shows it, approves the request posted under it, and the account page lists two keys", async ({
    page,
  }) => {
    await fill(page);
    const signedUp = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith(`${api}/signup`));
    await page.getByRole("button", { name: "Register" }).click();
    const { userHandle, credentialId } = (await signedUp).postDataJSON();
    // Sign-up finishes, its passkey on this device, before the dialog is used.
    await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
    const dialog = page.getByRole("dialog", { name: backupTitle });

    // The new device's request: a real key, since the approval derives its id. Absent until the device posts it.
    const spki = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey.export({ type: "spki", format: "der" });
    let posted: KeyRequest | undefined;
    await page.route(`**${api}/key-request/*`, (route) =>
      posted ? route.fulfill(json(posted)) : route.fulfill({ status: 404, ...json({ code: "not_found", error: "No device has answered this link." }) })
    );

    await dialog.getByRole("button", { name: /Use another device/ }).click();
    // The link carries the account, u1 in base64url, and its handle and passkeys, as /self/credential lists them.
    const shown = await dialog.locator("code").innerText();
    const match = /\/add-key#([A-Za-z0-9_-]{43})\.dTE\.(.+)$/.exec(shown);
    expect(match, shown).not.toBeNull();
    expect(match![2]).toBe(`${userHandle}.${credentialId}`);
    const qr = dialog.getByRole("img", { name: /QR code/ });
    await expect(qr).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);

    // A list read again, as when the tab regains focus, makes the link again under the same request.
    await page.route(`**${api}/self/credential`, (route) =>
      route.fulfill(json({ userHandle, items: [{ credentialId, keyId: "s" }, { credentialId: "YWRkZWQ", keyId: "a" }] }))
    );
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(dialog.locator("code")).toHaveText(new RegExp(`#${match![1]}\\.dTE\\.${userHandle}\\.${credentialId}\\.YWRkZWQ$`));

    // Ten passkeys of 64-byte ids make a code over 120 modules across, each still drawn at 3 CSS pixels.
    const longId = (fill: number) => Buffer.alloc(64, fill).toString("base64url");
    await page.route(`**${api}/self/credential`, (route) =>
      route.fulfill(
        json({ userHandle: longId(1), items: Array.from({ length: 10 }, (_, i) => ({ credentialId: longId(i + 2), keyId: `k${i}` })) })
      )
    );
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(async () => expect(Number((await qr.getAttribute("viewBox"))!.split(" ")[2])).toBeGreaterThan(120)).toPass();
    const modules = Number((await qr.getAttribute("viewBox"))!.split(" ")[2]);
    expect((await qr.boundingBox())!.width).toBeGreaterThanOrEqual(modules * 3);
    await page.route(`**${api}/self/credential`, (route) =>
      route.fulfill(json({ userHandle, items: [{ credentialId, keyId: "s" }, { credentialId: "YWRkZWQ", keyId: "a" }] }))
    );

    posted = {
      id: match![1],
      recorded: new Date().toISOString(),
      userId: "u1",
      publicKey: spki.toString("base64url"),
      credentialId: "AQID",
      possession: { assertion: { authenticatorData: "AQID", clientDataJson: "AQID", signature: "AQID" }, time: "2026-01-01T12:00:05Z" },
      userAgent: firefoxOnLinux,
      network: "203.0.113.0/24",
      callerNetwork: "198.51.100.0/24",
      state: KeyRequest_State.Pending,
    };
    await expect(dialog.getByText("Firefox on Linux", { exact: true })).toBeVisible();
    await expect(dialog.getByText("This request came from a different network")).toBeVisible();
    await expect(dialog.getByText(/It asked .* ago\./)).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);

    const created = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith(`${api}/self/key`));
    await dialog.getByRole("button", { name: "Approve" }).click();
    const body = (await created).postDataJSON();
    expect(body.content).toEqual({ publicKey: posted.publicKey, credentialId: "AQID", userId: "u1" });
    expect(body.possession.keyId).toBe(createHash("sha256").update(spki).digest("base64url"));
    await expect(dialog.getByText("Firefox on Linux can now log in to your account.")).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("main").getByText("2 keys")).toBeVisible();
    await expect(page.getByText("Your account holds one key")).toHaveCount(0);
  });

  test("a request that expires before it is approved stops the dialog with its notice", async ({ page }) => {
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();
    // Sign-up finishes, its passkey on this device, before the dialog is used.
    await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
    const dialog = page.getByRole("dialog", { name: backupTitle });
    const spki = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey.export({ type: "spki", format: "der" });
    let read = 0;
    await page.route(`**${api}/key-request/*`, (route) => {
      read++;
      if (read > 1) return route.fulfill({ status: 404, ...json({ code: "not_found", error: "The request expired." }) });
      const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!);
      return route.fulfill(
        json({
          id,
          recorded: new Date().toISOString(),
          userId: "u1",
          publicKey: spki.toString("base64url"),
          credentialId: "AQID",
          possession: { assertion: { authenticatorData: "AQID", clientDataJson: "AQID", signature: "AQID" }, time: "2026-01-01T12:00:05Z" },
          userAgent: firefoxOnLinux,
          network: "",
          callerNetwork: "",
          state: KeyRequest_State.Pending,
        } satisfies KeyRequest)
      );
    });

    await dialog.getByRole("button", { name: /Use another device/ }).click();
    await expect(dialog.getByRole("button", { name: "Approve" })).toBeVisible();
    await expect(dialog.getByRole("alert").filter({ hasText: "This request has expired" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Make a new link" })).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

  test("a security key that cannot verify the person leaves the dialog on its step with the reason, then a security key enrols under the account's handle", async ({
    page,
  }) => {
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();
    // Sign-up finishes, its passkey on this device, before the dialog is used.
    await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
    const dialog = page.getByRole("dialog", { name: backupTitle });

    const { authenticatorId } = await addSecurityKey(false);
    await dialog.getByRole("button", { name: /Use this browser/ }).click();
    await dialog.getByRole("button", { name: "Make the key" }).click();
    await expect(dialog.locator(".mc-status-line").getByText(/./)).not.toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Make the key" })).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);

    await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
    const verifying = await addSecurityKey(true);
    await dialog.getByRole("button", { name: "Make the key" }).click();
    await dialog.getByRole("button", { name: "Add it to your account" }).click();
    await expect(dialog.getByText("The new key can now log in to your account.")).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("main").getByText("2 keys")).toBeVisible();
    await expect(page.getByText("Your account holds one key")).toHaveCount(0);

    // The passkey the security key created sits under the sign-up passkey's handle, the account's.
    const held = (await cdp.send("WebAuthn.getCredentials", { authenticatorId: verifying.authenticatorId })).credentials;
    const added = held.filter((credential) => credential.credentialId !== verifying.signUpKey.credentialId);
    expect(added).toHaveLength(1);
    expect(added[0].userHandle).toBe(verifying.signUpKey.userHandle);
  });

  test("a security key already holding the account's passkey is refused, says so, and the account takes no key", async ({ page }) => {
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();
    // Sign-up finishes, its passkey on this device, before the dialog is used.
    await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
    const dialog = page.getByRole("dialog", { name: backupTitle });

    const { authenticatorId, signUpKey } = await addSecurityKey(true, { holdsSignUp: true });
    const posted: string[] = [];
    page.on("request", (request) => request.method() === "POST" && request.url().endsWith(`${api}/self/key`) && posted.push(request.url()));
    await dialog.getByRole("button", { name: /Use this browser/ }).click();
    await dialog.getByRole("button", { name: "Make the key" }).click();

    await expect(dialog.getByRole("alert").getByText("That device already holds a key for your account. Use another one.")).toBeVisible();
    const held = (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials;
    expect(held.map((credential) => credential.credentialId)).toEqual([signUpKey.credentialId]);
    expect(posted).toEqual([]);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
});

test("signing up goes straight from Register to the passkey prompt and reaches the account page", async ({
  page,
}) => {
  await fill(page);
  await expect(page.getByRole("heading", { name: "Create a passkey" })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByLabel(/password/i)).toHaveCount(0);

  await page.getByRole("button", { name: "Register" }).click();
  await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
});

test.describe("rejected", () => {
  test.use({ tolerated: [`${api}/signup`] });

  test("a sign-up with a taken email says so, offers log-in, keeps what was typed and the device's passkey", async ({
    page,
  }) => {
    await page.route(`**${api}/signup`, (route) =>
      route.fulfill({ status: 409, contentType: "application/json", body: "{}" })
    );
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: "That email already has an account" })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Log in" })).toHaveAttribute("href", /\/log-in$/);
    await expect(page.getByLabel("Name")).toHaveValue("Ada Lovelace");
    await expect(page.getByLabel("Email")).toHaveValue("ada@example.com");
    expect((await axe(page).analyze()).violations).toEqual([]);

    await page.goto("/sign-up");
    await expect(page.getByText("This device already has a passkey")).toHaveCount(0);
  });

  test("a rate-limited sign-up names the limit and when to try again", async ({ page }) => {
    await page.route(`**${api}/signup`, (route) =>
      route.fulfill({ status: 429, headers: { "Retry-After": "120" }, contentType: "text/plain", body: "rate_limited" })
    );
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: /rate limit.*Try again in 2 minutes/ })
    ).toBeVisible();
  });
});
