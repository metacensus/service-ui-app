import { createHash, generateKeyPairSync } from "node:crypto";
import { apiPrefix as api, DeviceLink_State, type DeviceLink } from "@metacensus/library-api";
import { axe, expect, registerPasskey, test } from "./app";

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
  test.use({ enrolled: false });

  test("signing up lands on the account page's Keys section, which holds the account until a key on another device joins", async ({
    page,
  }) => {
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();
    await expect(page).toHaveURL(/\/account#keys$/);
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
    await expect(page.getByText("Your account holds one key.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Add a second key" })).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);

    // Document loads need a session to resume.
    await page.route(`**${api}/refresh`, (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ token: "t", expiresIn: 900, refreshToken: "" }) })
    );
    await page.goto("/topics");
    await expect(page).toHaveURL(/\/account\?redirect=%2Ftopics#keys$/);
  });

  test("a phone joins through device link: the Keys section shows its address, takes the phone's code, approves, and lands on the dashboard", async ({
    page,
  }) => {
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();
    await expect(page).toHaveURL(/\/account#keys$/);

    // The phone's link: a real key, since the approval derives its id; claimed and proven as soon as this device claims it.
    const spki = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey.export({ type: "spki", format: "der" });
    let link: DeviceLink = {
      id: "link:1",
      recorded: "2026-01-01T12:00:00Z",
      publicKey: spki.toString("base64url"),
      credentialId: "AQID",
      deviceLabel: "Safari on iOS",
      code: "BCDFGHJK",
      state: DeviceLink_State.Pending,
    };
    await page.route(`**${api}/device-link**`, (route) => {
      const request = route.request();
      if (request.method() === "POST")
        link = {
          ...link,
          state: DeviceLink_State.Proven,
          claim: { userId: "u1", userName: "Test User" },
          possession: { assertion: { authenticatorData: "AQID", clientDataJson: "AQID", signature: "AQID" }, time: "2026-01-01T12:00:05Z" },
        };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(link) });
    });

    expect(await page.getByRole("heading", { level: 1 }).count()).toBe(1);
    await page.getByRole("button", { name: "Use your phone" }).click();
    await expect(page.getByText(`${new URL(page.url()).origin}/device`, { exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    expect((await axe(page).analyze()).violations).toEqual([]);

    await page.getByRole("textbox", { name: "Code" }).fill("BCDF-GHJK");
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByText("Safari on iOS", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "This is my device" }).click();
    const created = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith(`${api}/self/key`));
    await page.getByRole("button", { name: "Add this device to my account" }).click();
    const body = (await created).postDataJSON();
    expect(body.content.publicKey).toBe(link.publicKey);
    expect(body.possession.keyId).toBe(createHash("sha256").update(spki).digest("base64url"));
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("a security key that cannot verify the person leaves the person on the page with the reason and a retry, then a security key enrols under the account's handle", async ({
    page,
  }) => {
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();
    await expect(page).toHaveURL(/\/account#keys$/);

    const { authenticatorId } = await addSecurityKey(false);
    await page.getByRole("button", { name: "Add a key on another device" }).click();
    await expect(page.getByRole("alert").or(page.locator(".mc-status-line")).getByText(/Asked: your phone or security key/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page).toHaveURL(/\/account#keys$/);
    expect((await axe(page).analyze()).violations).toEqual([]);

    await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
    const verifying = await addSecurityKey(true);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // The passkey the security key created sits under the sign-up passkey's handle, the account's.
    const held = (await cdp.send("WebAuthn.getCredentials", { authenticatorId: verifying.authenticatorId })).credentials;
    const added = held.filter((credential) => credential.credentialId !== verifying.signUpKey.credentialId);
    expect(added).toHaveLength(1);
    expect(added[0].userHandle).toBe(verifying.signUpKey.userHandle);
  });

  test("a security key already holding the account's passkey is refused, says so, and the account takes no key", async ({ page }) => {
    await fill(page);
    await page.getByRole("button", { name: "Register" }).click();
    await expect(page).toHaveURL(/\/account#keys$/);

    const { authenticatorId, signUpKey } = await addSecurityKey(true, { holdsSignUp: true });
    const posted: string[] = [];
    page.on("request", (request) => request.method() === "POST" && request.url().endsWith(`${api}/self/key`) && posted.push(request.url()));
    await page.getByRole("button", { name: "Add a key on another device" }).click();

    await expect(
      page.getByRole("alert").getByText("That device already holds a key for your account. Use another one. Asked: your phone or security key.")
    ).toBeVisible();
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
  await expect(page).toHaveURL(/\/account#keys$/);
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
      page.getByRole("alert").filter({ hasText: "An account with this email already exists." })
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
