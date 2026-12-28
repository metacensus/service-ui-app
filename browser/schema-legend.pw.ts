import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1280, height: 500 } });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "" });
const entity = (name: string, parent = "") => ({ name, parent, key: [`${name}_id`], fields: [field(`${name}_id`)] });

test.beforeEach(async ({ page }) => {
  const run = {
    id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
    papers: [{ paperId: "p1", publicationFileId: "f1", inputSha256: "" }],
    frames: [{ version: "s001", sha256: "sha256:5c1d0e8a42", entities: [entity("farm"), entity("field", "farm")] }],
  };
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
  await page.goto("/topics/t1/topic-review/schema");
  await expect(page.locator("button[data-table]").first()).toBeVisible();
});

const legend = (page: Page) => page.getByTestId("schema-legend");
const footer = (page: Page) => page.getByRole("contentinfo");
const box = async (locator: ReturnType<typeof legend>) => (await locator.boundingBox())!;

test("the legend draws the cards' table and expanded-table outlines with their meanings", async ({ page }) => {
  const key = legend(page).getByRole("list", { name: "Table key" });
  await expect(key.locator("[data-table-key=table] path[data-outline]")).toBeVisible();
  await expect(key.locator("[data-table-key=expanded] path[data-outline]")).toBeVisible();
  await expect(key.getByText("child tables are shown")).toBeVisible();
});

test("scrolled within the Schema box the legend stays in view, and at the footer it stays above it", async ({ page }) => {
  // The page is made taller than the view, so it scrolls with the legend's box still ahead.
  await page.evaluate(() => { document.querySelector<HTMLElement>("[data-testid=schema-tree]")!.style.marginBottom = "1500px"; });
  const view = page.viewportSize()!;

  await page.evaluate(() => window.scrollTo(0, 300));
  const mid = await box(legend(page));
  expect(mid.y).toBeGreaterThanOrEqual(0);
  expect(mid.y + mid.height).toBeLessThanOrEqual(view.height);
  expect(mid.y + mid.height).toBeGreaterThan(view.height - 40);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(footer(page)).toBeInViewport();
  const end = await box(legend(page));
  const foot = (await footer(page).boundingBox())!;
  expect(end.y + end.height).toBeLessThanOrEqual(foot.y + 0.5);
  expect(end.y).toBeLessThan(foot.y);
});
