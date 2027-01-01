import { apiPrefix as api } from "@metacensus/library-api";
import { keyId } from "@metacensus/library-api/signing";
import type { Page, Route } from "@playwright/test";
import { passkeyReasons } from "../src/lib/passkey";
import { axe, backupTitle, expect, settled, test } from "./app";

test("log-in renders and passes axe", async ({ page }) => {
  await page.goto("/log-in");
  await expect(page.getByRole("heading", { name: "Log in." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByText("This device then keeps no key")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("signed out, an authenticated route leads to log-in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/log-in\?redirect=%2Fdashboard$/);
});

async function passkey() {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", privateKey)).toString("base64");
  return { pkcs8, kid: await keyId(publicKey) };
}

/** A virtual authenticator holding `pkcs8s`: this device's, or with `cable` a phone's over its QR code. */
async function authenticator(page: Page, transport: "internal" | "cable", ...pkcs8s: string[]) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport,
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  for (const [i, privateKey] of pkcs8s.entries())
    await cdp.send("WebAuthn.addCredential", {
      authenticatorId,
      credential: {
        credentialId: Buffer.from(`credential-${i}`).toString("base64"),
        isResidentCredential: true,
        rpId: "localhost",
        privateKey,
        userHandle: Buffer.from(`user-${i}`).toString("base64"),
        signCount: 0,
      },
    });
}

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

type Answer = Parameters<Route["fulfill"]>[0];

/**
 * The API: a session only after a login succeeds, login challenges expiring `expiresIn` ms after each is served, a
 * login answered by `login`, and `/self` naming `kid` as the sign-up key.
 * Returns how many challenges it has served.
 */
async function serve(
  page: Page,
  kid: string,
  {
    login = async () => json({ token: "t", expiresIn: 900, refreshToken: "" }),
    expiresIn = 5 * 60_000,
  }: { login?: () => Promise<Answer>; expiresIn?: number } = {}
) {
  const challenges = { served: 0 };
  let loggedIn = false;
  await page.route(`**${api}/login-challenge`, (route) => {
    challenges.served++;
    return route.fulfill(
      json({
        challenge: Buffer.alloc(32, challenges.served).toString("base64url"),
        expires: new Date(Date.now() + expiresIn).toISOString(),
      })
    );
  });
  await page.route(`**${api}/login`, async (route) => {
    const answer = await login();
    loggedIn = (answer?.status ?? 200) < 400;
    return route.fulfill(answer);
  });
  await page.route(`**${api}/self`, (route) =>
    route.fulfill(
      json({
        id: "u1",
        recorded: "2026-01-01T00:00:00Z",
        content: { name: "Test User", email: "test@example.invalid", country: "US" },
        userSignature: { keyId: kid },
      })
    )
  );
  // Once signed in, a document load resumes the session.
  await page.route(`**${api}/refresh`, (route) =>
    route.fulfill(loggedIn ? json({ token: "t", expiresIn: 900, refreshToken: "" }) : { ...json({}), status: 401 })
  );
  return challenges;
}

const signIn = (page: Page) => page.getByRole("button", { name: "Sign in with a passkey" }).click();

const storedPasskey = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open("metacensus-store");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("metacensus")) return resolve(null);
          const read = db.transaction("metacensus").objectStore("metacensus").get("passkey");
          read.onsuccess = () => resolve(read.result ?? null);
          read.onerror = () => reject(read.error);
        };
      })
  );

test("this device's passkey signs in by keyboard alone, and the session signs with it", async ({ page }) => {
  const mine = await passkey();
  await authenticator(page, "internal", mine.pkcs8);
  const challenges = await serve(page, mine.kid);
  await page.goto("/log-in");
  // The challenge is held before the press, so the press opens the prompt at once.
  await expect.poll(() => challenges.served).toBe(1);

  const button = page.getByRole("button", { name: "Sign in with a passkey" });
  for (let tabs = 0; tabs < 20 && !(await button.evaluate((el) => el === document.activeElement)); tabs++)
    await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/dashboard$/);
  expect(await storedPasskey(page)).toEqual({ credentialId: expect.anything(), publicKey: expect.any(String) });
  await expect(page.getByRole("banner").getByRole("button", { name: "Test User", exact: true })).toBeVisible();
  expect(challenges.served).toBe(1);
  // An account holding two keys meets no warning.
  await expect(page.getByText("Add a backup key")).toHaveCount(0);
});

test.describe("an account with one key", () => {
  test.use({ enrolled: false });

  // The warning's title; the dialog's title only starts with it.
  const warning = (page: Page) => page.getByText("Add a backup key", { exact: true });

  test("meets a warning on the page each log-in lands on, which Close shuts for the session", async ({ page }) => {
    const mine = await passkey();
    await authenticator(page, "internal", mine.pkcs8);
    const challenges = await serve(page, mine.kid);
    await page.goto("/log-in?redirect=%2Ftopics");
    await expect.poll(() => challenges.served).toBe(1);
    await signIn(page);

    await expect(page).toHaveURL(/\/topics$/);
    await expect(warning(page)).toBeVisible();
    await expect(page.getByText("Your account holds one key. If you lose it, you can't log in.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add a key", exact: true })).toBeVisible();
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);

    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(warning(page)).toHaveCount(0);
    await page.goto("/dashboard");
    // The header's name asks for a second key once the keys are read, so the warning would show by then.
    await expect(page.getByRole("banner").getByRole("button", { name: "Test User: add a second key" })).toBeVisible();
    await expect(warning(page)).toHaveCount(0);

    // The next log-in opens it again.
    await page.goto("/log-in");
    await signIn(page);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(warning(page)).toBeVisible();
  });

  test("Add a key on the warning opens the dialog on the account page, where the note stands in its place", async ({ page }) => {
    const mine = await passkey();
    await authenticator(page, "internal", mine.pkcs8);
    const challenges = await serve(page, mine.kid);
    await page.goto("/log-in");
    await expect.poll(() => challenges.served).toBe(1);
    await signIn(page);

    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole("button", { name: "Add a key", exact: true }).click();
    await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
    const dialog = page.getByRole("dialog", { name: backupTitle });
    await dialog.getByRole("button", { name: "Skip for now" }).click();
    await expect(page).toHaveURL(/\/account#keys$/);
    await expect(page.getByText("Your account holds one key", { exact: true })).toBeVisible();
    await expect(warning(page)).toHaveCount(0);
  });
});

test.describe("a log-in whose live keys cannot be read", () => {
  test.use({ enrolled: false, tolerated: [`${api}/self/credential`] });

  test("meets no one-key warning", async ({ page }) => {
    const mine = await passkey();
    await authenticator(page, "internal", mine.pkcs8);
    const challenges = await serve(page, mine.kid);
    let reads = 0;
    await page.route(`**${api}/self/credential`, (route) => {
      reads++;
      return route.fulfill({ status: 500, contentType: "text/plain", body: "down" });
    });
    await page.goto("/log-in");
    await expect.poll(() => challenges.served).toBe(1);
    await signIn(page);

    await expect(page).toHaveURL(/\/dashboard$/);
    // The count's read is retried twice before it fails; log-in may read them once more, to tell the password manager.
    await expect.poll(() => reads, { timeout: 20_000 }).toBeGreaterThanOrEqual(3);
    await expect(page.getByRole("banner").getByRole("button", { name: "Test User", exact: true })).toBeVisible();
    await expect(page.getByText("Add a backup key")).toHaveCount(0);
  });
});

test("a renewal refused because the key or its account was removed signs the person out and says why", async ({ page }) => {
  await page.route(`**${api}/refresh`, (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ code: "account_gone", error: "" }) })
  );
  await page.goto("/topics");
  await expect(page).toHaveURL(/\/log-in\?redirect=%2Ftopics$/);
  const notice = page.getByRole("alert").filter({ hasText: "You were signed out" });
  await expect(notice).toContainText("The key this device signed in with was removed, or its account was.");
  expect((await axe(page).analyze()).violations).toEqual([]);

  // The reason is said once: a later visit to log-in does not repeat it.
  await page.goto("/log-in");
  await expect(page.getByText("You were signed out")).toHaveCount(0);
});

test("a log-in that was sent somewhere outside the app lands on the dashboard", async ({ page }) => {
  const mine = await passkey();
  await authenticator(page, "internal", mine.pkcs8);
  const challenges = await serve(page, mine.kid);

  await page.goto("/log-in?redirect=%2F%2Fevil.example%2Fapprove");
  await expect.poll(() => challenges.served).toBe(1);
  await signIn(page);

  await expect(page).toHaveURL(/localhost[^/]*\/dashboard$/);
});

test("a held challenge is fetched again as it nears its expiry", async ({ page }) => {
  // The page holds a challenge until 30 s before it expires.
  const challenges = await serve(page, (await passkey()).kid, { expiresIn: 31_000 });
  await page.goto("/log-in");

  await expect.poll(() => challenges.served, { timeout: 5_000 }).toBeGreaterThanOrEqual(2);
});

test.describe("over hybrid", () => {
  test.use({ tolerated: [`${api}/topic`] });

  test("a phone signs in, this device keeps only which key signs, the Account page says another device signs, and a write signs with it", async ({
    page,
  }) => {
    const phone = await passkey();
    await authenticator(page, "cable", phone.pkcs8);
    await serve(page, phone.kid);
    await page.goto("/log-in");

    await signIn(page);

    await expect(page).toHaveURL(/\/dashboard$/);
    expect(await storedPasskey(page)).toEqual({
      credentialId: expect.anything(),
      publicKey: expect.any(String),
      otherDevice: true,
    });
    await expect(page.getByRole("banner").getByRole("button", { name: "Test User", exact: true })).toBeVisible();
    await page.goto("/account");
    await expect(page.getByRole("region", { name: "Signing on this session" })).toContainText("asks it");
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);

    // A write signs with the key the login stored, under its keyId. The API refuses it, so the page stays put.
    const signed: string[] = [];
    await page.route(new RegExp(`${api}/topic$`), (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      signed.push(route.request().postDataJSON().userSignature.keyId);
      return route.fulfill({ status: 500, contentType: "text/plain", body: "refused" });
    });
    await page.goto("/topics");
    await page.getByRole("button", { name: "Create topic" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Sleep");
    await dialog.getByLabel("Description").fill("How sleep shapes memory.");
    await dialog.getByLabel("Scientific question").fill("Does sleep help memory?");
    await dialog.getByRole("button", { name: "Create topic" }).click();
    // The member's first press that signs a record explains itself before the device asks.
    await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click();

    await expect.poll(() => signed).toEqual([phone.kid]);
  });
});

test.describe("refused", () => {
  test.use({ tolerated: [`${api}/login`] });

  test("a refused passkey says it did not sign in, keeps focus on the button and spends the challenge", async ({ page }) => {
    const theirs = await passkey();
    await authenticator(page, "internal", theirs.pkcs8);
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    const challenges = await serve(page, theirs.kid, {
      login: async () => {
        await answered;
        return { status: 401, contentType: "text/plain", body: "unauthenticated" };
      },
    });
    await page.goto("/log-in");
    await expect.poll(() => challenges.served).toBe(1);

    const button = page.getByRole("button", { name: /Sign in with a passkey|Signing in…/ });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-busy", "true");
    await expect(button).toBeFocused();
    answer();

    await expect(page.getByRole("alert")).toHaveText(/That passkey didn't sign you in\. Try again, or get started if you're new to MetaCensus\./);
    await expect(button).not.toHaveAttribute("aria-busy", "true");
    await expect(button).toBeFocused();
    await expect.poll(() => challenges.served).toBe(2);
    expect(await storedPasskey(page)).toBeNull();
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

  test("a refused log-in names the limit and when to try again", async ({ page }) => {
    const mine = await passkey();
    await authenticator(page, "internal", mine.pkcs8);
    await serve(page, mine.kid, {
      login: async () => ({ status: 429, headers: { "Retry-After": "45" }, contentType: "text/plain", body: "rate_limited" }),
    });
    await page.goto("/log-in");

    await signIn(page);

    await expect(page.getByRole("alert")).toHaveText(/rate limit.*Try again in 45 seconds/);
  });
});

test("a key the account didn't sign up with ends the session it opened, and stays on log-in", async ({ page }) => {
  const other = await passkey();
  await authenticator(page, "internal", other.pkcs8);
  await serve(page, (await passkey()).kid);
  await page.goto("/log-in");

  const loggedOut = page.waitForRequest(`**${api}/logout`);
  await signIn(page);
  await loggedOut;

  await expect(page.getByRole("alert")).toHaveText(passkeyReasons.notAccount);
  await expect(page).toHaveURL(/\/log-in$/);
  expect(await storedPasskey(page)).toBeNull();
});

test("with no passkey to offer, log-in says why and stays", async ({ page }) => {
  await authenticator(page, "internal");
  await serve(page, (await passkey()).kid);
  await page.goto("/log-in");

  await signIn(page);

  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  expect([passkeyReasons.cancelled, passkeyReasons.failed]).toContain(await alert.innerText());
  expect(await storedPasskey(page)).toBeNull();
});

test("at 375 px log-in's header keeps the full lockup", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/log-in");
  const home = page.getByRole("banner").locator(".mc-header-home");
  const lockup = (await home.locator("svg").boundingBox())!;
  expect(lockup.width).toBeGreaterThan(28);
  expect((await home.boundingBox())!.width).toBeGreaterThanOrEqual(lockup.width - 0.5);
});
