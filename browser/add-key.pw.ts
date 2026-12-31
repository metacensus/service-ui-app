import type { Locator, Page } from "@playwright/test";
import { axe, expect, settled, test } from "./app";

const preview = (screen: string) => `/add-key/preview?screen=${screen}`;

// Each screen, and words that show it is the one drawn.
const dialogScreens: [string, string][] = [
  ["dialog-choose", "Use another device"],
  ["dialog-here", "Your browser will ask where to keep the new key, then ask you to confirm it, twice."],
  ["dialog-here-confirm", "Confirm once more to add the new key to your account."],
  ["dialog-invite", "Open this link on the device you're adding, or scan the code with its camera."],
  ["dialog-approve", "A device is asking to add a key:"],
  ["dialog-approve-network", "This request came from a different network"],
  ["dialog-done", "Firefox on Linux can now log in to your account."],
  ["dialog-halfway", "Your key is made but not on your account yet"],
  ["dialog-unsupported", "This browser can't make passkeys"],
  ["dialog-expired", "This request has expired"],
  ["dialog-account-gone", "This account no longer exists"],
];
const joinScreens: [string, string][] = [
  ["join-reading", "Reading the request"],
  ["join-ask", "Your browser will ask you to confirm, twice: once to make the key, then once to sign for it."],
  ["join-waiting", "If you cancel, the key this browser made goes unused."],
  ["join-done", "This device can now log in"],
  ["join-expired", "This request has expired"],
  ["join-used", "This link was already used"],
  ["join-account-gone", "This account no longer exists"],
  ["join-halfway", "Your key is made but not on your account yet"],
  ["join-unsupported", "This browser can't make passkeys"],
  ["join-cancelled", "The key this browser made goes unused."],
  ["join-declined", "Nothing was added, and no key was made."],
];

/** No screen makes a kind of device or a gesture a requirement. */
async function expectNeutral(region: Locator) {
  expect(await region.innerText()).not.toMatch(/touch|phone|macbook|iphone|laptop|tablet|fingerprint|face id/i);
}

async function expectAccessible(page: Page) {
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
}

for (const [screen, words] of dialogScreens)
  test(`the add-a-key dialog's ${screen} screen says what to do in neutral words and passes axe`, async ({ page }) => {
    await page.goto(preview(screen));
    const dialog = page.getByRole("dialog", { name: "Add a key" });
    await expect(dialog.getByText(words, { exact: false }).first()).toBeVisible();
    await expectNeutral(dialog);
    await expectAccessible(page);
  });

for (const [screen, words] of joinScreens)
  test(`the new device's ${screen} screen says what to do in neutral words and passes axe`, async ({ page }) => {
    await page.goto(preview(screen));
    const main = page.getByRole("main");
    await expect(main.getByText(words, { exact: false }).first()).toBeVisible();
    await expectNeutral(main);
    await expectAccessible(page);
  });

test("a stop is an alert, and carries no step bar or device cue", async ({ page }) => {
  await page.goto(preview("dialog-expired"));
  const dialog = page.getByRole("dialog", { name: "Add a key" });
  await expect(dialog.getByRole("alert").filter({ hasText: "This request has expired" })).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Adding a key" })).toHaveCount(0);
  await expect(dialog.getByText("On this device")).toHaveCount(0);
});

test("a step screen shows the step bar, and the other choice sits before the main action", async ({ page }) => {
  await page.goto(preview("dialog-approve"));
  const dialog = page.getByRole("dialog", { name: "Add a key" });
  await expect(dialog.getByRole("list", { name: "Adding a key" }).locator('[aria-current="step"]')).toContainText("Approve");
  const other = await dialog.getByRole("button", { name: "Not mine" }).boundingBox();
  const main = await dialog.getByRole("button", { name: "Approve" }).boundingBox();
  expect(other!.x).toBeLessThan(main!.x);
});

test("the link shows as a QR code and as text, and Copy link copies it", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(preview("dialog-invite"));
  const dialog = page.getByRole("dialog", { name: "Add a key" });
  await expect(dialog.getByRole("img", { name: "QR code of the link to add a key" })).toBeVisible();
  const link = await dialog.locator("code").innerText();
  expect(link).toMatch(new RegExp(`^${baseURL}/add-key#[A-Za-z0-9_-]{43}\\.u1$`));
  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
});

test("the preview lists every screen", async ({ page }) => {
  await page.goto("/add-key/preview");
  await expect(page.getByRole("main").getByRole("link")).toHaveCount(dialogScreens.length + joinScreens.length);
  await expectAccessible(page);
});
