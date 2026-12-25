import { apiPrefix as api } from "@metacensus/library-api";
import { axe, expect, mark, settled, survived, test } from "./app";

test.use({ signedIn: true });

test("the account menu opens by keyboard and logs out", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => calls.push(new URL(request.url()).pathname));
  await page.goto("/dashboard");
  const account = page.getByRole("button", { name: "Test User" });
  await expect(account).toBeVisible();

  for (let tabs = 0; tabs < 20 && !(await account.evaluate((el) => el === document.activeElement)); tabs++)
    await page.keyboard.press("Tab");
  await expect(account).toBeFocused();
  await page.keyboard.press("Enter");
  const logOut = page.getByRole("menuitem", { name: "Log out" });
  await expect(page.getByRole("menuitem", { name: "Account" })).toBeFocused();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.keyboard.press("ArrowDown");
  await expect(logOut).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/log-in$/);
  expect(calls).toContain(`${api}/logout`);
});

test("the shell's links navigate without a document load", async ({ page }) => {
  const refreshes: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === `${api}/refresh`) refreshes.push(request.url());
  });
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Test User" })).toBeVisible();
  await mark(page);

  const header = page.getByRole("banner");
  const footer = page.getByRole("contentinfo");
  const steps = [
    { scope: header, name: "Topics", path: "/topics" },
    { scope: header, name: "Contributors", path: "/contributors" },
    { scope: header, name: "Dashboard", path: "/dashboard" },
    { scope: footer, name: "Topics", path: "/topics" },
    { scope: footer, name: "Contributors", path: "/contributors" },
    { scope: footer, name: "Dashboard", path: "/dashboard" },
  ];
  for (const { scope, name, path } of steps) {
    await scope.getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(scope.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    if (path === "/dashboard") await expect(page.getByText("You are in no topic yet.", { exact: true })).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);
    expect(await survived(page)).toBe(true);
  }

  await page.goto("/topics");
  await mark(page);
  await header.getByRole("link", { name: /metacensus/i }).first().click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(await survived(page)).toBe(true);
  expect(refreshes).toHaveLength(2);
});

test("at 375 px the header keeps the Menu and the account button on one row", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/dashboard");
  const header = page.getByRole("banner");
  const account = header.getByRole("button", { name: "Test User" });
  await expect(account).toBeVisible();
  const menu = (await header.getByText("Menu", { exact: true }).boundingBox())!;
  const box = (await account.boundingBox())!;
  expect(Math.abs(menu.y + menu.height / 2 - (box.y + box.height / 2))).toBeLessThan(2);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
});
