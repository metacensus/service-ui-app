import type { Page } from "@playwright/test";
import { expect, test } from "./app";

test.use({ signedIn: true });

/** The relative luminance of the page's background, 0 black to 1 white. */
const ground = (page: Page) =>
  page.evaluate(() => {
    const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g)!.map(Number);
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
