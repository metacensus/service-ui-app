import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "" });
const batch = { name: "batch", parent: "", key: ["batch_id"], fields: [field("batch_id"), field("label")] };
const trial = { name: "trial", parent: "batch", key: ["trial_id"], fields: [field("trial_id")] };
const frame = { version: "s001", sha256: "sha256:11fa67f990", entities: [batch, trial] };

// Aaron reads two batches, Baker one, Cole three.
const papers = [
  { id: "p1", family: "Aaron", batches: 2 },
  { id: "p2", family: "Baker", batches: 1 },
  { id: "p3", family: "Cole", batches: 3 },
];
const cell = (name: string) => ({ field: name, values: [{ kind: "Text", text: "x", number: "", flag: false, missing: "" }] });
const results = papers.map((paper) => ({
  id: `res-${paper.id}`, paperId: paper.id, schemaVersion: "s001", topicId: "t1", runId: "r1", evidence: [],
  rows: Array.from({ length: paper.batches }, (_, i) => ({ entity: "batch", key: `${paper.id}-${i}`, parentKey: "", cells: [cell("batch_id"), cell("label")] })),
}));

const serve = async (page: Page) => {
  const run = {
    id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
    papers: papers.map((paper) => ({ paperId: paper.id, publicationFileId: "f1", inputSha256: "" })),
    frames: [frame],
  };
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: r.schemaVersion, rows: r.rows.length })) })),
  );
  for (const result of results) await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(
      json({
        items: papers.map((paper) => ({
          id: paper.id, topicId: "t1", publicationId: `pub-${paper.id}`, authorId: "u1",
          publication: { id: `pub-${paper.id}`, title: `Study ${paper.id}`, published: { year: "2023", month: "Mar", day: "4" }, authors: [{ family: paper.family, given: "A", literal: "", orcid: "" }] },
        })),
      }),
    ),
  );
};

const card = (page: Page) => page.locator("button[data-table=batch]");
const drawer = (page: Page) => page.getByTestId("table-drawer");
const legend = (page: Page) => page.getByTestId("schema-legend");
/** The header line above the tree: the run's name and the papers filter. */
const line = (page: Page) => page.getByRole("button", { name: /^Papers · / }).locator("xpath=ancestor::div[contains(@class,'flex-wrap')][1]");
const box = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!;
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 640 });
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  await card(page).click();
  await expect(drawer(page)).toBeVisible();
  await settled(page);
});

test("a contracted drawer is the shared height, with the room and the legend's lift following it", async ({ page }) => {
  const height = await page.evaluate(() => innerHeight);
  const shown = await box(drawer(page));
  expect(shown.height).toBeCloseTo(height * 0.45, 0);
  const room = await page.getByTestId("schema-tree").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
  expect(room).toBeCloseTo(shown.height, 0);
  const legendBox = await box(legend(page));
  expect(shown.y - (legendBox.y + legendBox.height)).toBeCloseTo(16, 0);
});

for (const width of [1100, 375]) {
  test(`at ${width}px the Display button covers neither the legend nor the drawer's views`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await settled(page);
    const display = await box(page.getByRole("button", { name: "Display" }));
    const apart = (a: typeof display, b: typeof display) =>
      a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    expect(apart(display, await box(legend(page)))).toBe(true);
    expect(apart(display, await box(drawer(page).getByRole("tabpanel")))).toBe(true);
  });
}

test("expanding takes the view below the header line, hides the legend and keeps focus off the tree", async ({ page }) => {
  const toggle = drawer(page).getByRole("button", { name: "Expand Batch" });
  const heading = await box(drawer(page).getByRole("heading", { level: 2 }));
  const control = await box(toggle);
  expect(Math.abs(control.y + control.height / 2 - (heading.y + heading.height / 2))).toBeLessThan(heading.height);
  await toggle.click();
  await expect(drawer(page).getByRole("button", { name: "Contract Batch" })).toBeFocused();
  await expect(drawer(page)).toHaveAttribute("data-expanded", "");
  // The tree's smooth scroll to the top, started as the drawer opened, may still be running: the line holds the top through it.
  await expect.poll(async () => Math.abs((await box(line(page))).y)).toBeLessThan(1);

  const above = await box(line(page));
  const shown = await box(drawer(page));
  expect(shown.y).toBeCloseTo(above.y + above.height, 0);
  expect(shown.y + shown.height).toBeCloseTo(await page.evaluate(() => innerHeight), 0);
  await expect(legend(page)).toBeHidden();

  await page.getByRole("button", { name: /^Papers · / }).focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.closest("[data-testid=table-drawer]") !== null)).toBe(true);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("while expanded the wheel moves nothing beneath the drawer", async ({ page }) => {
  await drawer(page).getByRole("button", { name: "Expand Batch" }).click();
  await settled(page);
  const before = await scrollY(page);
  const heading = await box(drawer(page).getByRole("heading", { level: 2 }));
  await page.mouse.move(heading.x + 20, heading.y + heading.height / 2);
  await page.mouse.wheel(0, 400);
  expect(await scrollY(page)).toBe(before);
});

test("the papers filter opens over the expanded drawer and drives its rows", async ({ page }) => {
  await drawer(page).getByRole("button", { name: "Expand Batch" }).click();
  await settled(page);
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await expect(drawer(page).getByRole("heading", { level: 2 })).toHaveText("batch · 6 rows");
  await expect(drawer(page).getByRole("grid", { name: "Batch rows" })).toHaveAttribute("aria-rowcount", "7");

  await page.getByRole("button", { name: "Papers · 3 of 3 shown" }).click();
  const filter = page.getByRole("dialog");
  await filter.getByRole("checkbox", { name: "2023 Cole" }).uncheck();
  await expect(drawer(page).getByRole("heading", { level: 2 })).toHaveText("batch · 3 rows");
  await expect(drawer(page).getByRole("grid", { name: "Batch rows" })).toHaveAttribute("aria-rowcount", "4");

  await page.keyboard.press("Escape");
  await expect(filter).toBeHidden();
  await expect(drawer(page)).toHaveAttribute("data-expanded", "");
});

test("a header line that wraps moves the drawer's top with it", async ({ page }) => {
  await drawer(page).getByRole("button", { name: "Expand Batch" }).click();
  await page.setViewportSize({ width: 320, height: 640 });
  await settled(page);
  await expect
    .poll(async () => {
      const above = await box(line(page));
      return Math.abs((await box(drawer(page))).y - (above.y + above.height));
    })
    .toBeLessThan(1);
});

test("Escape contracts to the tree as it was, then closes onto its card", async ({ page }) => {
  const canvas = page.getByTestId("schema-canvas");
  await canvas.evaluate((el) => el.scrollTo(7, 5));
  await page.evaluate(() => window.scrollTo(0, 30));
  const was = { page: await scrollY(page), canvas: await canvas.evaluate((el) => [el.scrollLeft, el.scrollTop]) };

  await drawer(page).getByRole("button", { name: "Expand Batch" }).click();
  await expect(drawer(page)).toHaveAttribute("data-expanded", "");
  await page.keyboard.press("Escape");
  await expect(drawer(page)).not.toHaveAttribute("data-expanded", "");
  await expect(card(page)).toHaveAttribute("aria-pressed", "true");
  expect(await scrollY(page)).toBe(was.page);
  expect(await canvas.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual(was.canvas);

  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeHidden();
  await expect(card(page)).toBeFocused();
});

test("closing while expanded puts the page back", async ({ page }) => {
  await page.evaluate(() => window.scrollTo(0, 30));
  const before = await scrollY(page);
  await drawer(page).getByRole("button", { name: "Expand Batch" }).click();
  await drawer(page).getByRole("button", { name: "Close Batch" }).click();
  await expect(drawer(page)).toBeHidden();
  expect(await scrollY(page)).toBe(before);
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
});

test("each tab previews what it shows, on hover and on keyboard focus", async ({ page }) => {
  const previews = {
    Mapping: "Which printed wording each field reads, as a list and a graph",
    Rows: "Every row the shown papers read for this table, a column per field",
  };
  for (const [name, text] of Object.entries(previews)) {
    await drawer(page).getByRole("tab", { name }).hover();
    await expect(page.getByText(text)).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(page.getByText(text)).toBeHidden();
  }
  await drawer(page).getByRole("tab", { name: "Mapping" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(drawer(page).getByRole("tab", { name: "Rows" })).toBeFocused();
  await expect(page.getByText(previews.Rows)).toBeVisible();
});

test("a long panel scrolls inside the drawer, which holds its height", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 320 });
  await settled(page);
  const shown = await box(drawer(page));
  const content = drawer(page).getByRole("tabpanel").locator(":scope > div");
  expect(await content.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await content.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  expect(await content.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const held = await box(content);
  expect(held.y + held.height).toBeLessThanOrEqual(shown.y + shown.height);
  expect(await box(drawer(page))).toEqual(shown);
});

test("Escape on an open tab preview closes the preview and leaves the drawer open", async ({ page }) => {
  const text = "Which printed wording each field reads, as a list and a graph";
  await drawer(page).getByRole("tab", { name: "Mapping" }).focus();
  await expect(page.getByText(text)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText(text)).toBeHidden();
  await expect(drawer(page)).toBeVisible();
});
