import { apiPrefix as api } from "@metacensus/library-api";
import { axe, expect, settled, test } from "./app";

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
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await main.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/log-in$/);
  expect(calls).toContain(`${api}/logout`);
});

test.describe("a key list that cannot be read", () => {
  test.use({ tolerated: [`${api}/self/key`] });

  test("says so apart from an empty list, offers Check again, and reads the list again", async ({ page }) => {
    let failing = true;
    await page.route(`**${api}/self/key`, (route) =>
      failing
        ? route.fulfill({ status: 500, contentType: "text/plain", body: "down" })
        : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [] }) })
    );
    await page.goto("/account");

    const main = page.getByRole("main");
    // The read is retried twice before it fails.
    await expect(main.getByText("We couldn't check which keys your account holds.")).toHaveCount(1, { timeout: 20_000 });
    await expect(main.getByText("Your account holds one key.")).toHaveCount(0);
    expect((await axe(page).analyze()).violations).toEqual([]);

    failing = false;
    await main.getByRole("button", { name: "Check again" }).click();
    await expect(main.getByText("Your account holds one key.")).toBeVisible();
  });

  test("a member who opened the page stays on it when Check again lists their keys", async ({ page }) => {
    let failing = true;
    await page.route(`**${api}/self/key`, (route) =>
      failing
        ? route.fulfill({ status: 500, contentType: "text/plain", body: "down" })
        : route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ items: [{ id: "key:1", recorded: "2026-02-03T00:00:00Z", content: { publicKey: "k", credentialId: "c", userId: "u1" } }] }),
          })
    );
    await page.goto("/account");

    const main = page.getByRole("main");
    await expect(main.getByRole("button", { name: "Check again" })).toBeVisible({ timeout: 20_000 });
    failing = false;
    await main.getByRole("button", { name: "Check again" }).click();
    await expect(main.getByText("2 keys")).toBeVisible();
    await expect(page).toHaveURL(/\/account$/);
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
            body: JSON.stringify({ items: [{ credentialId: "c2lnbi11cA", keyId: "s" }], userHandle: "dXNlcg" }),
          })
    );
    await page.goto("/account");

    const main = page.getByRole("main");
    await expect(main.getByText("2 keys")).toBeVisible();
    // The read is retried twice before it fails.
    await expect(main.getByRole("button", { name: "Check again" })).toBeVisible({ timeout: 20_000 });
    await expect(main.getByRole("button", { name: "Add a key on another device" })).toHaveCount(0);
    await expect(main.getByRole("heading", { name: "Add a key", exact: true })).toBeVisible();
    await expect(main.getByText("We couldn't check which keys your account holds.")).toHaveCount(0);

    failing = false;
    await main.getByRole("button", { name: "Check again" }).click();
    await expect(main.getByRole("button", { name: "Add a key on another device" })).toBeEnabled();
    await expect(main.getByRole("heading", { name: "Add another key" })).toBeVisible();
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
    await expect(main.getByRole("button", { name: "Add a key on another device" })).toHaveCount(0);
  });
});
