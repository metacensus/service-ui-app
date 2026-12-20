import { apiPrefix as api, type TopicList } from "@metacensus/library-api";
import { expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 375, height: 812 } });

test("the dashboard keeps the filter label and Columns visible while typing", async ({ page }) => {
  const topics: TopicList = {
    items: [{ id: "t1", recorded: "2026-01-01T00:00:00Z", authorId: "u1", content: { name: "Sleep", description: "Memory" } }],
  };
  await page.route(`**${api}/topic/t1/**`, (route) => route.fulfill({ json: { items: [] } }));
  await page.route(new RegExp(`${api}/topic(\\?.*)?$`), (route) => route.fulfill({ json: topics }));
  await page.goto("/dashboard");
  await page.getByLabel("Filter topics").fill("Sleep");
  await expect(page.getByText("Filter topics", { exact: true })).toBeVisible();
  await expect(page.getByText("Filter topics", { exact: true })).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByRole("button", { name: "Columns" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
