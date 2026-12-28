import type { Page } from "@playwright/test";
import { expect, test } from "./app";

test.use({ signedIn: true });

/** The relative luminance of the page's background, 0 black to 1 white. A canvas turns any colour syntax into rgb. */
const ground = (page: Page) =>
  page.evaluate(() => {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    context.fillStyle = getComputedStyle(document.body).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    const linear = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  });

test("the signed-in app's ground follows the system's colour scheme", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Test User" })).toBeVisible();
  // The ground may fade between schemes, so each reading is polled until it lands.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => ground(page)).toBeLessThan(0.1);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => ground(page)).toBeGreaterThan(0.9);
});

/** Opens the Display control and picks a theme by its label. */
const choose = async (page: Page, theme: "System" | "Light" | "Dark") => {
  await page.getByRole("button", { name: "Display" }).click();
  await page.getByRole("radio", { name: new RegExp(`^${theme}`) }).click({ force: true });
  await page.keyboard.press("Escape");
};

for (const [os, pick, dark] of [
  ["light", "Dark", true],
  ["dark", "Light", false],
] as const) {
  test(`choosing ${pick} under a ${os} system sets the ground and survives a reload`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: os });
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: "Test User" })).toBeVisible();
    const settled = (shown: boolean) => (shown ? expect.poll(() => ground(page)).toBeLessThan(0.1) : expect.poll(() => ground(page)).toBeGreaterThan(0.9));
    await settled(!dark);
    await choose(page, pick);
    await settled(dark);
    await page.reload();
    await expect(page.getByRole("button", { name: "Test User" })).toBeVisible();
    await settled(dark);
    expect(await page.evaluate(() => localStorage.getItem("mc-theme"))).toBe(dark ? "dark" : "light");
    // System follows the OS again, and drops the stored choice.
    await choose(page, "System");
    await settled(!dark);
    expect(await page.evaluate(() => localStorage.getItem("mc-theme"))).toBeNull();
  });
}
