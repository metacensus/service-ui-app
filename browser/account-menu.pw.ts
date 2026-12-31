import type { Page } from "@playwright/test";
import { axe, expect, registerPasskey, settled, test } from "./app";

const trigger = (page: Page, name: string) => page.getByRole("banner").getByRole("button", { name, exact: true });

async function register(page: Page) {
  await page.goto("/sign-up");
  await page.getByLabel("Name", { exact: true }).fill("Ada Lovelace");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("Country").selectOption("GB");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
  await page.getByRole("dialog", { name: "Add a key" }).getByRole("button", { name: "Cancel" }).click();
}

test.describe("a session with no key of the account's", () => {
  test.use({ signedIn: true });

  test("carries the key mark on the member's name, and the menu holds Account, which opens it, then Log out", async ({ page }) => {
    await page.goto("/topics");
    const name = trigger(page, "Test User: no key on this device");
    await expect(name).toBeVisible();
    await expect(name.locator("svg.mc-icon[class*=\"caution\"]")).toHaveCount(1);

    await name.click();
    await expect(page.getByRole("menuitem")).toHaveText(["Account: no key on this device", "Log out"]);
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);

    await page.getByRole("menuitem", { name: "Account: no key on this device" }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
  });

  test("leaves the bottom of the page to the page: no key button sits there", async ({ page }) => {
    await page.goto("/topics");
    await expect(trigger(page, "Test User: no key on this device")).toBeVisible();
    await expect(page.locator("[data-key-strip]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(No key on this device|Key set up|Signing with another device)$/ })).toHaveCount(0);
    const reserve = await page.evaluate(() => getComputedStyle(document.body).paddingBottom);
    expect(reserve).toBe("0px");
  });
});

test.describe("an account with one key, signed up on this device", () => {
  test.use({ enrolled: false });

  test("says on the name and the Account item that a second key is wanted", async ({ context, page }) => {
    await registerPasskey(context, page);
    await register(page);
    await expect(page).toHaveURL(/\/account#keys$/);

    const name = trigger(page, "Test User: add a second key");
    await expect(name.locator("svg.mc-icon[class*=\"caution\"]")).toHaveCount(1);
    await name.click();
    await expect(page.getByRole("menuitem")).toHaveText(["Account: add a second key", "Log out"]);
  });
});

test("a session holding a key of an account that holds two carries no mark, and its Account item is plain", async ({ context, page }) => {
  await registerPasskey(context, page);
  await register(page);
  await expect(page).toHaveURL(/\/account#keys$/);
  await expect(page.getByRole("main").getByText("2 keys")).toBeVisible();

  const name = trigger(page, "Test User");
  await expect(name).toBeVisible();
  await expect(name.locator("svg.mc-icon[class*=\"caution\"]")).toHaveCount(0);
  await name.click();
  await expect(page.getByRole("menuitem")).toHaveText(["Account", "Log out"]);
});
