import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { runLabel } from "../src/features/extraction/runModel";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "" });
const entity = (name: string, parent: string) => ({ name, parent, key: [`${name}_id`], fields: [field(`${name}_id`)] });

// The child is listed before its parent, and a second root follows both.
// Batch has nine fields but six columns: "printed_label" folds into "label", and only "batch_id" and "label" are ever filled.
const batch = {
  ...entity("batch", ""),
  fields: [
    field("batch_id"), field("printed_label"), { ...field("label"), printedField: "printed_label" }, field("notes"),
    { ...field("count"), type: "integer" }, { ...field("score"), type: "number", computed: { fromField: "label", via: "weight" } }, field("tag"),
  ],
};
// Trial has twenty columns.
const trial = { ...entity("trial", "batch"), fields: Array.from({ length: 20 }, (_, i) => field(i === 0 ? "trial_id" : `trial_${i}`)) };
const reading = entity("reading", "batch");
const sample = entity("sample", "trial");
// Site has 60 columns, more than the card holds at 3px a tick.
const site = { ...entity("site", ""), fields: Array.from({ length: 60 }, (_, i) => field(`site_${i}`)) };
const frameOne = { version: "s001", sha256: "sha256:11fa67f990", entities: [batch] };
const frameTwo = { version: "s002", sha256: "sha256:3f9a1c7e55", entities: [sample, trial, reading, batch, site] };
const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
  papers: ["p1", "p2", "p3"].map((paperId) => ({ paperId, publicationFileId: "f1", inputSha256: "" })),
  frames: [frameOne, frameTwo],
};

const cell = (name: string, kind: string) => ({ field: name, values: [{ kind, text: "x", number: "", flag: false, missing: kind === "Missing" ? "not_reported" : "" }] });
const row = (entityName: string, key: string) => ({
  entity: entityName,
  key,
  parentKey: "",
  cells: entityName === "batch" ? [cell("batch_id", "Text"), cell("printed_label", "Text"), cell("notes", "Missing")] : [],
});
const rows = (entityName: string, count: number) => Array.from({ length: count }, (_, i) => row(entityName, `${entityName}${i}`));
const results = [
  { id: "res1", paperId: "p1", schemaVersion: "s001", rows: rows("batch", 3) },
  { id: "res2", paperId: "p2", schemaVersion: "s002", rows: [...rows("batch", 1), ...rows("trial", 2), ...rows("sample", 1)] },
  { id: "res3", paperId: "p3", schemaVersion: "s002", rows: [...rows("batch", 1), ...rows("trial", 1), ...rows("site", 1)] },
].map((result) => ({ ...result, topicId: "t1", runId: "r1", evidence: [] }));

const serve = async (page: Page) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: r.schemaVersion, rows: r.rows.length })) })),
  );
  for (const result of results) await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: ["p1", "p2", "p3"].map((id) => ({ id, topicId: "t1", publicationId: `pub-${id}`, authorId: "u1", publication: { id: `pub-${id}`, title: `Paper ${id}`, published: "", authors: [] } })) })),
  );
};

const card = (page: Page, name: string) => page.locator(`button[data-table="${name}"]`);
const tab = (page: Page, name: string) => page.locator(`button[data-tab="${name}"]`);
const line = (page: Page, child: string) => page.locator(`[data-line-target="${child}"]`);
/** A line may lie flat, with no box to scroll to, so it is pointed at where it is. */
const pointAt = async (page: Page, child: string) => {
  // The page may still be scrolling to its new height, so the line is pointed at once it holds still.
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await line(page, child).boundingBox());
      return now === last || ((last = now), false);
    })
    .toBe(true);
  const box = (await line(page, child).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
};
/** The card's box on the page, so a scroll of the window does not move it. */
const cardBox = async (page: Page, name: string) => {
  const box = (await card(page, name).locator("xpath=ancestor::article").boundingBox())!;
  return { ...box, y: box.y + (await page.evaluate(() => window.scrollY)) };
};

test("the page names its run, has one h1, and lands expanded on every table with its rows and unit", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  await expect(page.getByText(`Run: ${runLabel(run)}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Schema"]);

  await expect(page.locator("button[data-table]")).toHaveText(["batch", "trial", "sample", "reading", "site"]);
  await expect(card(page, "batch").locator("xpath=ancestor::article")).toContainText("2 rows");
  await expect(card(page, "site").locator("xpath=ancestor::article")).toContainText("1 row");
  await expect(page.getByText("Counting values")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("an opened parent shows its child count and lines to its children; folding it leaves stubs, and its folded children stay folded", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  await expect(card(page, "sample")).toBeVisible();

  await expect(tab(page, "batch")).toHaveAccessibleName("Hide the 2 child tables of batch");
  await expect(tab(page, "batch")).toContainText("2");
  await expect(tab(page, "batch")).toHaveAttribute("aria-expanded", "true");
  // The tab is as tall as the card, clipped to a chevron, and stands against its right edge.
  const tabBox = (await tab(page, "batch").boundingBox())!;
  const box = await cardBox(page, "batch");
  expect(tabBox.height).toBeGreaterThanOrEqual(box.height - 2);
  expect(Math.abs(tabBox.x - (box.x + box.width))).toBeLessThan(4);
  expect(await tab(page, "batch").evaluate((el) => getComputedStyle(el).clipPath)).toContain("polygon");
  await expect(tab(page, "site")).toHaveCount(0);
  await expect(page.locator("[data-line]")).toHaveCount(3);
  await expect(page.locator("[data-stub]")).toHaveCount(0);

  await tab(page, "trial").click();
  await expect(card(page, "sample")).toHaveCount(0);
  await expect(page.locator("[data-stub]")).toHaveCount(1);
  await tab(page, "batch").click();
  await expect(page.locator("button[data-table]")).toHaveText(["batch", "site"]);
  await expect(tab(page, "batch")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("[data-stub]")).toHaveCount(2);
  await expect(page.locator("[data-line]")).toHaveCount(0);

  // Opened again, batch's children come back with trial still folded, and batch settles centred on them.
  await tab(page, "batch").click();
  await expect(page.locator("button[data-table]")).toHaveText(["batch", "trial", "reading", "site"]);
  await expect(page.locator("[data-stub]")).toHaveCount(1);
  const middle = async (name: string) => {
    const { y, height } = await cardBox(page, name);
    return y + height / 2;
  };
  await expect.poll(async () => Math.abs((await middle("batch")) - ((await middle("trial")) + (await middle("reading"))) / 2)).toBeLessThan(1);
  expect((await cardBox(page, "trial")).x).toBeGreaterThan(box.x + box.width);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("the tab is blue and accent-inked when opened, and keyboard focus draws a ring inside its chevron", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  const fill = tab(page, "batch").locator("[data-tab-fill]");
  const paint = () => fill.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, ink: getComputedStyle(el.parentElement!).color }));
  const opened = await paint();
  await tab(page, "batch").focus();
  await page.keyboard.press("Enter");
  await expect(tab(page, "batch")).toHaveAttribute("aria-expanded", "false");
  const folded = await paint();
  expect(opened.bg).not.toBe(folded.bg);
  expect(opened.ink).not.toBe(folded.ink);
  // Focus shows the button's colour around the fill, which is drawn 2px inside the clip.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(tab(page, "batch")).toBeFocused();
  const ring = await tab(page, "batch").evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, inset: getComputedStyle(el.firstElementChild!).top }));
  expect(ring.inset).toBe("2px");
  expect(ring.bg).not.toBe("rgba(0, 0, 0, 0)");
});

test("a line and a card share one selection style, and a line says each child row belongs to one parent row", async ({ page }) => {
  await serve(page);
  // A member sees no join band, which would move the tree after the pointer found it.
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [{ id: "u1" }] }) }));
  await page.goto("/topics/t1/topic-review/schema");

  const stroke = (child: string) => page.locator(`path[data-line="${child}"]`).evaluate((el) => getComputedStyle(el).stroke);
  const opened = await stroke("trial");
  expect(await stroke("reading")).toBe(opened);

  await pointAt(page, "trial");
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByTestId("schema-tree").getByRole("status")).toHaveText("Each trial row belongs to one batch row.");
  await expect(line(page, "trial")).toHaveAttribute("aria-pressed", "true");
  const selectedStroke = await stroke("trial");
  expect(selectedStroke).not.toBe(opened);
  expect(await stroke("reading")).toBe(opened);

  // A selected card takes the same stroke on its outline, and the line lets go.
  await card(page, "trial").click();
  await expect(card(page, "trial")).toHaveAttribute("aria-pressed", "true");
  // The line's words go; the card's drawer holds the mapping's own status.
  await expect(page.getByTestId("schema-tree").getByRole("status").filter({ hasText: "belongs to one" })).toHaveCount(0);
  const outline = await page.locator('[data-card="trial"] [data-outline]').evaluate((el) => `${getComputedStyle(el).stroke} ${getComputedStyle(el).strokeWidth}`);
  expect(outline).toBe(`${selectedStroke} 3px`);
  expect(await stroke("trial")).toBe(opened);
  // The card's drawer docks over the lower viewport, so it is closed to point at the tree.
  await page.getByRole("button", { name: "Close trial" }).click();
  await expect(page.getByTestId("table-drawer")).toHaveCount(0);
  await expect(line(page, "reading")).toBeInViewport();

  // The explanation is also the line's name, read on hover and focus.
  await expect(line(page, "reading")).toHaveAccessibleName("Each reading row belongs to one batch row.");
  await pointAt(page, "reading");
  await expect(page.locator(".mc-tooltip")).toHaveText("Each reading row belongs to one batch row.");

  // Folding the parent takes a selected child out of the selection.
  await tab(page, "batch").click();
  await expect(card(page, "trial")).toHaveCount(0);
  await tab(page, "batch").click();
  await expect(card(page, "trial")).toHaveAttribute("aria-pressed", "false");
});

test("a run with several frames chooses among them from the legend, and each frame shows its own tables", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  const legend = page.getByTestId("schema-legend");
  const choose = legend.getByRole("button", { name: "Schema s002 · 3f9a1c7e" });
  await expect(choose).toBeVisible();
  await expect(card(page, "trial")).toBeVisible();

  await choose.click();
  await expect(page.getByRole("menuitemradio")).toHaveCount(2);
  await expect(page.getByRole("menuitemradio", { checked: true })).toHaveText(/s002/);
  await page.getByRole("menuitemradio", { name: "s001 · 11fa67f9 · 1 paper" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(legend.getByRole("button", { name: "Schema s001 · 11fa67f9" })).toBeVisible();
  await expect(page.locator("button[data-table]")).toHaveText(["batch"]);

  await legend.getByRole("button", { name: "Schema s001 · 11fa67f9" }).click();
  await page.getByRole("menuitemradio", { checked: true }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(legend.getByRole("button", { name: "Schema s001 · 11fa67f9" })).toBeVisible();
  await expect(page.locator("button[data-table]")).toHaveText(["batch"]);
  await expect(page.locator("article")).toContainText("3 rows");
  await expect(page.locator("button[data-tab]")).toHaveCount(0);
});

test("the header is one line, and the legend stays at the viewport's bottom, above the drawer", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  const filter = page.getByTestId("papers-filter");
  const run = page.getByText("Run:");
  const tabs = page.getByRole("navigation", { name: "Review sections" });
  const [runBox, tabsBox, filterBox] = await Promise.all([run.boundingBox(), tabs.boundingBox(), filter.boundingBox()]);
  // The run's name sits on the tabs' line, and the filter below it.
  expect(runBox!.y).toBeLessThan(tabsBox!.y + tabsBox!.height);
  expect(filterBox!.y).toBeGreaterThanOrEqual(tabsBox!.y + tabsBox!.height - 1);
  await expect(page.getByText(/^\d+ papers?$/)).toHaveCount(0);
  // The filter is the one trigger, however few papers the frame has, so it is one line.
  expect(filterBox!.height).toBeLessThan(runBox!.height * 3);
  await expect(filter.getByRole("checkbox")).toHaveCount(0);

  const legend = page.getByTestId("schema-legend");
  const view = page.viewportSize()!;
  const atRest = (await legend.boundingBox())!;
  expect(atRest.x).toBeLessThan(120);
  // It clears the Display button, which holds the viewport's left edge.
  expect(atRest.x).toBeGreaterThanOrEqual(60);
  expect(atRest.y + atRest.height).toBeGreaterThan(view.height - 40);

  // Scrolled to the page's foot, it rests at its box's end, still in view.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const scrolled = (await legend.boundingBox())!;
  expect(scrolled.x).toBeLessThan(120);
  expect(scrolled.y + scrolled.height).toBeLessThanOrEqual(view.height);

  await page.locator("button[data-table=batch]").click();
  const drawer = (await page.getByTestId("table-drawer").boundingBox())!;
  const lifted = (await legend.boundingBox())!;
  expect(lifted.y + lifted.height).toBeLessThanOrEqual(drawer.y);
});

test("a card's strip has a tick per column, filled or hollow, and the card keeps its size", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  const batchCard = card(page, "batch").locator("xpath=ancestor::article");
  const strip = batchCard.locator("[data-strip]");
  // The legend names each kind and the hollow tick.
  await expect(page.locator("[data-strip-legend] li")).toHaveText(["key field", "vocabulary field", "computed field", "number", "text", "never filled"]);

  // The printed field folds into "label", so six columns remain; the key, the computed field, the number and three texts.
  await expect(strip).toHaveAccessibleName("6 fields, 4 never filled; 1 key field, 1 computed field, 1 number, 3 text");
  await expect(strip.locator("[data-filled=true]")).toHaveCount(2);
  await expect(strip.locator("[data-filled=false]")).toHaveCount(4);
  await expect(strip.locator("[data-kind=key]")).toHaveCount(1);
  await expect(strip.locator("[data-kind=computed]")).toHaveCount(1);
  await expect(strip.locator("[data-kind=number]")).toHaveCount(1);
  await expect(strip.locator("[data-kind=text]")).toHaveCount(3);
  // A filled tick is 12px tall and a hollow one 8px, both at the one width the largest table sets.
  const heights = await strip.locator("> span").evaluateAll((ticks) => ticks.map((tick) => [tick.getBoundingClientRect().width, tick.getBoundingClientRect().height]));
  expect(new Set(heights.map(([width]) => width)).size).toBe(1);
  expect(heights.map(([, height]) => height)).toEqual([12, 12, 8, 8, 8, 8]);
  // A table whose rows hold no cell is hollow throughout; sixty ticks share the one width, and the strip fits inside the card.
  const wide = card(page, "site").locator("xpath=ancestor::article");
  await expect(wide.locator("[data-strip]")).toHaveAccessibleName("60 fields, 60 never filled; 60 text");
  const wideBox = (await wide.boundingBox())!;
  const wideStrip = (await wide.locator("[data-strip]").boundingBox())!;
  expect(wideStrip.x + wideStrip.width).toBeLessThanOrEqual(wideBox.x + wideBox.width);
  const tickWidth = await wide.locator("[data-strip] > span").first().evaluate((el) => el.getBoundingClientRect().width);
  expect(tickWidth).toBeGreaterThanOrEqual(1);
  expect(heights[0][0]).toBeCloseTo(tickWidth, 3);
  const spans = await wide.locator("[data-strip] > span").evaluateAll((ticks) => ticks.map((tick) => tick.getBoundingClientRect().right));
  expect(Math.max(...spans)).toBeLessThanOrEqual(wideBox.x + wideBox.width);

  // A strip's length shows its column count: six columns are shorter than twenty.
  const trialStrip = card(page, "trial").locator("xpath=ancestor::article").locator("[data-strip]");
  await expect(trialStrip).toHaveAccessibleName("20 fields, 20 never filled; 1 key field, 19 text");
  const lastRight = (locator: typeof strip) => locator.locator("> span").last().evaluate((el) => el.getBoundingClientRect().right - el.parentElement!.getBoundingClientRect().left);
  expect(await lastRight(strip)).toBeLessThan(await lastRight(trialStrip));
  // The strip sits inside the card's box beside the name and the count.
  const box = (await batchCard.boundingBox())!;
  const tick = (await strip.boundingBox())!;
  expect(tick.y).toBeGreaterThan(box.y);
  expect(tick.y + tick.height).toBeLessThanOrEqual(box.y + box.height);
  expect(tick.x + tick.width).toBeLessThanOrEqual(box.x + box.width);
  await expect(strip.locator("[data-filled=true]").first()).toBeVisible();
  const count = batchCard.getByText("2 rows");
  const countBox = (await count.boundingBox())!;
  expect(countBox.y + countBox.height).toBeLessThanOrEqual(tick.y + 1);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test.describe("a table's drawer", () => {
  const drawer = (page: Page) => page.getByTestId("table-drawer");
  /** The drawer docks over the viewport's lower part, so the tree is scrolled to above it. */
  const clearOfDrawer = (page: Page) =>
    page.getByTestId("schema-tree").evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 100));

  test("opens from a card with its fields under underlined tabs, and closes by its button or Escape, clearing the card", async ({ page }) => {
    await serve(page);
    await page.goto("/topics/t1/topic-review/schema");
    await expect(drawer(page)).toHaveCount(0);

    await card(page, "batch").click();
    await expect(drawer(page)).toBeVisible();
    await expect(drawer(page).getByRole("heading", { level: 2 })).toHaveText("batch · 2 rows");
    await expect(drawer(page).getByRole("tab")).toHaveText(["Mapping", "Rows"]);
    await expect(drawer(page).getByRole("tab", { name: "Mapping" })).toHaveAttribute("aria-selected", "true");
    await expect(drawer(page).getByRole("tabpanel").locator("[data-entry]")).toHaveText(["printed label", "label", "count", "score", "batch id", "notes", "tag"]);

    // The header is one line: the name, the other tab and the close control all sit within the first tab's row.
    const row = (await drawer(page).getByRole("tab", { name: "Mapping" }).boundingBox())!;
    for (const part of [drawer(page).getByRole("heading", { level: 2 }), drawer(page).getByRole("tab", { name: "Rows" }), drawer(page).getByRole("button", { name: "Close batch" })]) {
      const box = (await part.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(row.y - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(row.y + row.height + 1);
    }

    // Underlined tabs, not pills: square corners, and the selected tab has no fill of its own.
    const tab = drawer(page).getByRole("tab", { name: "Mapping" });
    const style = await tab.evaluate((el) => {
      const s = getComputedStyle(el);
      return { background: s.backgroundColor, radius: s.borderTopLeftRadius };
    });
    expect(style.radius).toBe("0px");
    expect(style.background).toBe("rgba(0, 0, 0, 0)");

    await drawer(page).getByRole("tab", { name: "Rows" }).click();
    await expect(drawer(page).getByTestId("rows-grid")).toBeVisible();

    // Another card switches the drawer; the same card, or its close button, closes it.
    await card(page, "site").click();
    await expect(drawer(page).getByRole("heading", { level: 2 })).toHaveText("site · 1 row");
    await expect(card(page, "batch")).toHaveAttribute("aria-pressed", "false");
    await card(page, "site").click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(card(page, "site")).toHaveAttribute("aria-pressed", "false");

    await card(page, "batch").click();
    await drawer(page).getByRole("button", { name: "Close batch" }).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(card(page, "batch")).toHaveAttribute("aria-pressed", "false");
    // Closing returns focus to the card that opened the drawer.
    await expect(card(page, "batch")).toBeFocused();

    await card(page, "batch").click();
    // The card previews while the pointer rests on it, and an open preview takes the first Escape, so the pointer leaves first.
    const away = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    await page.mouse.move(away.x + 4, away.y + away.height / 2, { steps: 3 });
    await expect(page.locator(".mc-preview")).toHaveCount(0);
    // A tab with a preview takes every Escape itself, open or not, so Escape here starts from the drawer's own control.
    await drawer(page).getByRole("button", { name: "Expand Batch" }).focus();
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(card(page, "batch")).toHaveAttribute("aria-pressed", "false");
    await expect(card(page, "batch")).toBeFocused();

    await card(page, "site").click();
    await card(page, "site").click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(card(page, "site")).toBeFocused();
  });

  test("Escape from a focused tab contracts the drawer, then closes it onto its card", async ({ page }) => {
    await serve(page);
    await page.goto("/topics/t1/topic-review/schema");
    await card(page, "batch").click();
    await drawer(page).getByRole("button", { name: "Expand Batch" }).click();
    await expect(drawer(page)).toHaveAttribute("data-expanded", "");
    await drawer(page).getByRole("tab", { name: "Rows" }).focus();
    await page.keyboard.press("Escape");
    await expect(drawer(page)).not.toHaveAttribute("data-expanded", "");
    await drawer(page).getByRole("tab", { name: "Rows" }).focus();
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(card(page, "batch")).toBeFocused();
  });

  test("a selected line leaves the drawer as it is, and the tree stays usable above it", async ({ page }) => {
    await serve(page);
    await page.goto("/topics/t1/topic-review/schema");
    await card(page, "batch").click();
    await expect(drawer(page)).toBeVisible();

    await clearOfDrawer(page);
    await pointAt(page, "trial");
    await page.mouse.down();
    await page.mouse.up();
    await expect(line(page, "trial")).toHaveAttribute("aria-pressed", "true");
    await expect(drawer(page).getByRole("heading", { level: 2 })).toHaveText("batch · 2 rows");

    // Closing the drawer leaves the selected line alone.
    await drawer(page).getByRole("button", { name: "Close batch" }).click();
    await expect(line(page, "trial")).toHaveAttribute("aria-pressed", "true");

    // The drawer is about 45% of the viewport and the tree above it takes clicks.
    await card(page, "trial").click();
    const viewport = page.viewportSize()!;
    const box = (await drawer(page).boundingBox())!;
    expect(box.height).toBeGreaterThan(viewport.height * 0.4);
    expect(box.height).toBeLessThan(viewport.height * 0.5);
    await tab(page, "batch").click();
    await expect(card(page, "trial")).toHaveCount(0);
    await expect(drawer(page)).toHaveCount(0);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
});
