import { apiPrefix as api } from "@metacensus/library-api";
import AxeBuilder from "@axe-core/playwright";
import { axe, expect, test } from "./app";

test.use({
  signedIn: true,
  viewport: { width: 375, height: 812 },
  // A topic with no protocol answers 404.
  tolerated: [`${api}/topic/t1/protocol`],
});

test("on a phone the step bar keeps one row, scrolls sideways and shows the current step either way", async ({ page }) => {
  // The statements page and the dashboard, each with nothing in it.
  await page.route(new RegExp(`${api}/topic/t1/(prop|vote|member|paper)(\\?.*)?$`), (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })
  );
  await page.route(`**${api}/topic/t1/protocol`, (route) => route.fulfill({ status: 404, body: "" }));
  // Let the bar lay out in the fallback font before Inter arrives.
  let releaseFonts!: () => void;
  const fonts = new Promise<void>((resolve) => { releaseFonts = resolve; });
  await page.route("**/*.woff2", async (route) => {
    await fonts;
    await route.continue();
  });
  await page.goto("/topics/t1/topic-consensus-statements", { waitUntil: "domcontentloaded" });
  const bar = page.getByRole("navigation", { name: "Topic stages" });
  const dashboard = bar.getByRole("link", { name: "Dashboard" });
  const current = bar.getByRole("link", { name: "Statements" });
  await expect(current).toHaveAttribute("aria-current", "page");

  await expect(current).toBeInViewport({ ratio: 1 });
  releaseFonts();
  await page.evaluate(() => document.fonts.ready);

  const [dash, cur] = [await dashboard.boundingBox(), await current.boundingBox()];
  for (const link of await bar.getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(cur!.y).toBe(dash!.y);
  expect(await bar.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(current).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await axe(page).analyze()).violations).toEqual([]);

  // Only the preceding link grows. The current link moves without resizing.
  await dashboard.evaluate((link) => { link.style.minWidth = "160px"; });
  await expect(current).toBeInViewport({ ratio: 1 });

  // A DOM click, which, unlike Playwright's, scrolls nothing into view itself.
  await dashboard.evaluate((link: HTMLElement) => link.click());
  await expect(dashboard).toHaveAttribute("aria-current", "page");
  await expect(dashboard).toBeInViewport({ ratio: 1 });
});

for (const [path, name] of [
  ["topic-details", "Details"],
  ["topic-papers", "Papers"],
  ["topic-contributors", "Contributors"],
  ["topic-consensus-statements", "Statements"],
]) {
  test(`the ${name} tab has one h1, naming the tab`, async ({ page }) => {
    await page.route(new RegExp(`${api}/topic/t1/(prop|vote|member|paper)(\\?.*)?$`), (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })
    );
    await page.goto(`/topics/t1/${path}`);
    await expect(page.getByRole("heading", { level: 2, name: "Sleep", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText([name]);
    const outline = await new AxeBuilder({ page }).withRules(["heading-order", "page-has-heading-one"]).analyze();
    expect(outline.violations).toEqual([]);
  });
}
