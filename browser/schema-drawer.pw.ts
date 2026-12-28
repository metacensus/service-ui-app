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

const handle = (page: Page) => drawer(page).getByRole("separator", { name: "Resize Batch fields" });
const viewport = (page: Page) => page.evaluate(() => innerHeight);

test("dragging the divider's handle sets the drawer's height, and the tree's room and the legend follow", async ({ page }) => {
  const before = await box(drawer(page));
  const grip = await box(handle(page));
  const x = grip.x + grip.width / 2;
  await page.mouse.move(x, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, grip.y + grip.height / 2 - 100, { steps: 5 });
  await page.mouse.up();
  const taller = await box(drawer(page));
  expect(taller.height).toBeGreaterThan(before.height + 80);
  await expect(drawer(page)).not.toHaveAttribute("data-expanded", "");
  const room = await page.getByTestId("schema-tree").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
  expect(room).toBeCloseTo(taller.height, 0);
  const legendBox = await box(legend(page));
  expect(taller.y - (legendBox.y + legendBox.height)).toBeCloseTo(16, 0);

  const grip2 = await box(handle(page));
  await page.mouse.move(x, grip2.y + grip2.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, grip2.y + grip2.height / 2 + 200, { steps: 5 });
  await page.mouse.up();
  expect((await box(drawer(page))).height).toBeLessThan(taller.height - 150);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("the handle moves by keyboard and reports its place", async ({ page }) => {
  await handle(page).focus();
  await expect(handle(page)).toHaveAttribute("aria-valuenow", "45");
  const before = await box(drawer(page));
  await page.keyboard.press("ArrowUp");
  await expect(handle(page)).toHaveAttribute("aria-valuenow", "50");
  expect((await box(drawer(page))).height).toBeGreaterThan(before.height + 20);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(handle(page)).toHaveAttribute("aria-valuenow", "40");
  await page.keyboard.press("Home");
  await expect(handle(page)).toHaveAttribute("aria-valuenow", "15");
  expect((await box(drawer(page))).height).toBeCloseTo((await viewport(page)) * 0.15, 0);
});

test("dragging the handle all the way up pops the drawer out with the handle at the top, and dragging it down restores the page", async ({ page }) => {
  const grip = await box(handle(page));
  const x = grip.x + grip.width / 2;
  await page.mouse.move(x, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, 2, { steps: 8 });
  await page.mouse.up();
  await expect(drawer(page)).toHaveAttribute("data-expanded", "");
  await expect(handle(page)).toHaveAttribute("aria-valuetext", "Full page");
  await expect(legend(page)).toBeHidden();
  const full = await box(drawer(page));
  expect(full.y + full.height).toBeCloseTo(await viewport(page), 0);
  const top = await box(handle(page));
  expect(Math.abs(top.y + top.height - full.y)).toBeLessThanOrEqual(2);
  expect(top.height).toBeLessThan(24);
  await page.screenshot({ path: "test-results/schema-drawer-popped-out.png" });

  const at = await box(handle(page));
  await page.mouse.move(x, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, at.y + at.height / 2 + 250, { steps: 8 });
  await page.mouse.up();
  await expect(drawer(page)).not.toHaveAttribute("data-expanded", "");
  await expect(legend(page)).toBeVisible();
  expect((await box(drawer(page))).height).toBeLessThan(full.height - 200);
});

test("the handle's End key pops out, an arrow down restores, and the X closes the drawer at any height", async ({ page }) => {
  await handle(page).focus();
  await page.keyboard.press("End");
  await expect(drawer(page)).toHaveAttribute("data-expanded", "");
  await page.keyboard.press("ArrowDown");
  await expect(drawer(page)).not.toHaveAttribute("data-expanded", "");
  await page.keyboard.press("End");
  await drawer(page).getByRole("button", { name: "Close Batch" }).click();
  await expect(drawer(page)).toHaveCount(0);

  await card(page).click();
  await handle(page).focus();
  await page.keyboard.press("Home");
  await drawer(page).getByRole("button", { name: "Close Batch" }).click();
  await expect(drawer(page)).toHaveCount(0);
});

test("the handle lies above the divider: a press on a tab's top edge chooses the tab", async ({ page }) => {
  const rows = drawer(page).getByRole("tab", { name: "Rows" });
  const tab = await box(rows);
  const grip = await box(handle(page));
  expect(grip.y + grip.height).toBeLessThanOrEqual(tab.y);
  await page.mouse.click(tab.x + tab.width / 2, tab.y + 1);
  await expect(rows).toHaveAttribute("aria-selected", "true");
});

test("the grip is grabbable at a narrow drawer width, clear of the title and buttons", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await settled(page);
  const grip = await box(handle(page));
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("[role=separator]") !== null, { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 });
  expect(hit).toBe(true);
  const before = await box(drawer(page));
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 - 80, { steps: 4 });
  await page.mouse.up();
  expect((await box(drawer(page))).height).toBeGreaterThan(before.height + 60);
});
