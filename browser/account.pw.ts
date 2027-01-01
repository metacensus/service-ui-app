import { apiPrefix as api } from "@metacensus/library-api";
import { axe, backupTitle, expect, settled, test } from "./app";

test.use({ signedIn: true });

test("the account page holds the member's details, keys, signing state and log out in one column", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => calls.push(new URL(request.url()).pathname));
  await page.goto("/account");

  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText(["You", "Keys", "Signing on this session", "Session"]);
  await expect(main.getByText("test@example.com")).toBeVisible();
  await expect(main.getByText("2 keys")).toBeVisible();
  await expect(main.getByText("Sign-up passkey")).toBeVisible();
  await expect(main.getByText("Made 3 Feb 2026")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Add another key" })).toBeVisible();
  await expect(page.getByText("Your account holds one key")).toHaveCount(0);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await main.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/log-in$/);
  expect(calls).toContain(`${api}/logout`);
});

test.describe("an account with one key", () => {
  test.use({ enrolled: false });

  test("keeps a note above the keys that stays across visits, opens the dialog titled to say why, and skips to the page", async ({ page }) => {
    await page.goto("/account");
    const main = page.getByRole("main");
    const note = main.getByText("Your account holds one key");
    await expect(note).toBeVisible();
    await expect(main.getByText("If you lose it, you can't log in. Add a second key to keep your account.")).toBeVisible();
    expect((await note.boundingBox())!.y).toBeLessThan((await main.getByText("Sign-up passkey").boundingBox())!.y);
    await expect(main.getByRole("button", { name: "Close" })).toHaveCount(0);
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);

    await page.reload();
    await expect(note).toBeVisible();

    await main.getByRole("button", { name: "Add a key", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: backupTitle });
    await expect(dialog).toBeVisible();
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
    await dialog.getByRole("button", { name: "Skip for now" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/account$/);
    await expect(note).toBeVisible();
  });
});

test.describe("a key list that cannot be read", () => {
  test.use({ tolerated: [`${api}/self/key`] });

  test("says so apart from an empty list, offers Check again, and shows the list in place once it reads", async ({ page }) => {
    let failing = true;
    await page.route(`**${api}/self/key`, (route) =>
      failing ? route.fulfill({ status: 500, contentType: "text/plain", body: "down" }) : route.fallback()
    );
    await page.goto("/account");

    const main = page.getByRole("main");
    // The read is retried twice before it fails.
    await expect(main.getByText("We couldn't check which keys your account holds.")).toHaveCount(1, { timeout: 20_000 });
    await expect(main.getByText("Your account holds one key")).toHaveCount(0);
    expect((await axe(page).analyze()).violations).toEqual([]);

    failing = false;
    await main.getByRole("button", { name: "Check again" }).click();
    await expect(main.getByText("2 keys", { exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { name: "Add another key" })).toBeVisible();
    await expect(page).toHaveURL(/\/account$/);
  });
});

test.describe("revocations that cannot be read", () => {
  test.use({ tolerated: [`${api}/self/key-revocation`] });

  test("leave the count as the live keys state it, offer Check again, and read the revocations again", async ({ page }) => {
    let failing = true;
    await page.route(`**${api}/self/key-revocation`, (route) =>
      failing ? route.fulfill({ status: 500, contentType: "text/plain", body: "down" }) : route.fallback()
    );
    await page.goto("/account");

    const main = page.getByRole("main");
    // The read is retried twice before it fails.
    await expect(main.getByRole("button", { name: "Check again" })).toBeVisible({ timeout: 20_000 });
    await expect(main.getByText("2 keys", { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "Add a key", exact: true })).toHaveCount(0);
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);

    failing = false;
    await main.getByRole("button", { name: "Check again" }).click();
    await expect(main.getByText("2 keys", { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "Add a key", exact: true })).toBeEnabled();
  });
});

test.describe("an account handle that cannot be read", () => {
  test.use({ tolerated: [`${api}/self/credential`] });

  test("offers Check again in place of adding a key, and adds one once the handle reads", async ({ page }) => {
    let failing = true;
    await page.route(`**${api}/self/credential`, (route) =>
      failing
        ? route.fulfill({ status: 501, contentType: "text/plain", body: "unimplemented" })
        : route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ items: [{ credentialId: "c2lnbi11cA", keyId: "s" }, { credentialId: "YWRkZWQ", keyId: "c" }], userHandle: "dXNlcg" }),
          })
    );
    await page.goto("/account");

    const main = page.getByRole("main");
    await expect(main.getByText("2 keys")).toBeVisible();
    // The read is retried twice before it fails.
    await expect(main.getByRole("button", { name: "Check again" })).toBeVisible({ timeout: 20_000 });
    await expect(main.getByRole("button", { name: "Add a key", exact: true })).toHaveCount(0);
    await expect(main.getByRole("heading", { name: "Add a key", exact: true })).toBeVisible();
    await expect(main.getByText("We couldn't check which keys your account holds.")).toHaveCount(0);

    failing = false;
    await main.getByRole("button", { name: "Check again" }).click();
    await expect(main.getByRole("button", { name: "Add a key", exact: true })).toBeEnabled();
    await expect(main.getByRole("heading", { name: "Add another key" })).toBeVisible();
  });

  test.describe("on an account with one key", () => {
    test.use({ enrolled: false });

    test("claims no count of its keys, on the page or the name in the header", async ({ page }) => {
      await page.route(`**${api}/self/credential`, (route) => route.fulfill({ status: 500, contentType: "text/plain", body: "down" }));
      await page.goto("/account");

      const main = page.getByRole("main");
      // The read is retried twice before it fails.
      await expect(main.getByRole("button", { name: "Check again" })).toBeVisible({ timeout: 20_000 });
      await expect(main.getByText("1 key. We couldn't check which were removed.", { exact: true })).toBeVisible();
      await expect(main.getByText("Your account holds one key")).toHaveCount(0);
      await expect(page.getByRole("banner").getByRole("button", { name: "Test User: add a second key" })).toHaveCount(0);
    });
  });

  test("offers Check again for a handle that is not base64url", async ({ page }) => {
    await page.route(`**${api}/self/credential`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [{ credentialId: "c2lnbi11cA", keyId: "s" }], userHandle: "%%%" }),
      })
    );
    await page.goto("/account");

    const main = page.getByRole("main");
    await expect(main.getByRole("button", { name: "Check again" })).toBeVisible();
    await expect(main.getByRole("button", { name: "Add a key", exact: true })).toHaveCount(0);
  });
});
