import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1280, height: 1000 } });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string, rest: Record<string, unknown> = {}) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", ...rest });

// "label" reads the printed field "label_printed" and holds the vocabulary "shades"; "sample.batch" leads with its table's name, and "sample.site" would read as "site" without it.
const sample = {
  name: "sample",
  parent: "",
  key: ["sample_id"],
  fields: [
    field("sample_id"),
    field("label_printed"),
    field("label", { printedField: "label_printed", vocabulary: "shades" }),
    field("amount"),
    field("note"),
    field("sample.batch"),
    field("sample.site"),
    field("site"),
  ],
};
// "measured_concentration_at_baseline" is longer than a head shows whole.
const reading = { name: "reading", parent: "", key: ["reading_id"], fields: [field("reading_id"), field("value"), field("measured_concentration_at_baseline")] };
// "visit" has rows in each paper to compare: v1's and v2's labels read one entry printed two ways, their notes one gap's reason, and v3 reads as v2 does.
const visit = { name: "visit", parent: "", key: ["visit_id"], fields: [field("visit_id"), field("label", { vocabulary: "shades" }), field("note"), field("place")] };
// A chain, site → plot → core, with photo a sibling of core and point a 5,000-row table under plot.
const site = { name: "site", parent: "", key: ["site_id"], fields: [field("site_id"), field("name")] };
const plot = { name: "plot", parent: "site", key: ["plot_id"], fields: [field("plot_id"), field("cover", { vocabulary: "shades" })] };
const core = { name: "core", parent: "plot", key: ["core_id"], fields: [field("core_id"), field("depth")] };
const photo = { name: "photo", parent: "plot", key: ["photo_id"], fields: [field("photo_id")] };
const point = { name: "point", parent: "plot", key: ["point_id"], fields: [field("point_id")] };
const frame = { version: "s001", sha256: "sha256:11fa67f990", entities: [sample, reading, visit, site, plot, core, photo, point] };
const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
  papers: ["p1", "p2"].map((paperId) => ({ paperId, publicationFileId: "f1", inputSha256: "" })),
  frames: [frame],
};
const authors = { p1: ["Okafor", "2021"], p2: ["Lindqvist", "2019"] };

const value = (kind: string, rest: Record<string, unknown> = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...rest });
const text = (t: string) => value("Text", { text: t });
const term = (id: string, printed: string) => value("Term", { term: { vocabulary: "shades", id, printed } });
const missing = (reason: string) => value("Missing", { missing: reason });
const cell = (name: string, ...values: unknown[]) => ({ field: name, values });
const row = (entity: string, key: string, cells: unknown[], parentKey = "") => ({ entity, key, parentKey, cells });

const long = "free words that run on well past the width of any column the grid draws, and on again";
// One row per mark, a row of nothing, then a row holding two read values and an amount of 2 beside the 12.
const sampleRows = [
  row("sample", "read-row", [cell("label", term("a", "pale one")), cell("amount", text("n")), cell("sample.batch", text("B-7")), cell("sample.site", text("north")), cell("site", text("south"))]),
  row("sample", "waiting-row", [cell("label", term("", "an unlisted shade"))]),
  row("sample", "printed-row", [cell("label", missing("not_reported")), cell("label_printed", text("the printed shade"))]),
  row("sample", "gap-row", [cell("label", missing("not_reported")), cell("note", missing("not_applicable"))]),
  row("sample", "number-row", [cell("amount", value("Number", { number: "12" }))]),
  row("sample", "text-row", [cell("note", text(long))]),
  row("sample", "empty-row", []),
  row("sample", "two-row", [cell("label", term("a", "pale one"), term("b", "deep one")), cell("amount", value("Number", { number: "2" }))]),
];
// Core "c3" names no plot.
const chainRows = [
  row("site", "s1", [cell("site_id", text("S1")), cell("name", text("North"))]),
  row("site", "s2", [cell("site_id", text("S2")), cell("name", text("South"))]),
  row("plot", "pl1", [cell("plot_id", text("P1")), cell("cover", term("a", "pale one"))], "s1"),
  row("plot", "pl2", [cell("plot_id", text("P2")), cell("cover", term("b", "deep one"))], "s2"),
  row("photo", "ph1", [cell("photo_id", text("F1"))], "pl1"),
  row("core", "c1", [cell("core_id", text("C1")), cell("depth", text("10"))], "pl1"),
  row("core", "c2", [cell("core_id", text("C2")), cell("depth", text("20"))], "pl2"),
  row("core", "c3", [cell("core_id", text("C3")), cell("depth", text("30"))]),
  row("core", "c4", [cell("core_id", text("C4")), cell("depth", text("40"))], "pl1"),
  ...Array.from({ length: 5000 }, (_, i) => row("point", `pt${i}`, [cell("point_id", text(`T${i}`))], "pl2")),
];
const manyRows = Array.from({ length: 5000 }, (_, i) => row("reading", `r${i}`, [cell("value", value("Number", { number: String(i) }))]));
const visitRow = (key: string, printed: string, place: string) => row("visit", key, [cell("label", term("a", printed)), cell("note", missing("not_reported")), cell("place", text(place))]);
const results = [
  { id: "res1", paperId: "p1", schemaVersion: "s001", rows: [...sampleRows, visitRow("v1", "pale one", "north"), ...chainRows] },
  { id: "res2", paperId: "p2", schemaVersion: "s001", rows: [...manyRows, visitRow("v2", "pale", "south"), visitRow("v3", "pale", "south")] },
].map((result) => ({ ...result, topicId: "t1", runId: "r1", evidence: [] }));

const serve = async (page: Page) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) =>
    route.fulfill(json({ items: [{ name: "shades", entries: [{ id: "a", label: "Pale shade", aliases: [] }, { id: "b", label: "Deep shade", aliases: [] }], retired: [] }] })),
  );
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: r.schemaVersion, rows: r.rows.length })) })),
  );
  for (const result of results) await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(
      json({
        items: (["p1", "p2"] as const).map((id) => ({
          id,
          topicId: "t1",
          publicationId: `pub-${id}`,
          authorId: "u1",
          publication: { id: `pub-${id}`, title: `Paper ${id}`, published: { year: authors[id][1], month: "", day: "" }, authors: [{ family: authors[id][0], given: "A", literal: "", orcid: "" }] },
        })),
      }),
    ),
  );
};

const drawer = (page: Page) => page.getByTestId("table-drawer");
const grid = (page: Page) => page.getByTestId("rows-grid");
const open = async (page: Page, table: string) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator(`button[data-table="${table}"]`).click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await expect(grid(page)).toBeVisible();
};
const gridRow = (page: Page, index: number) => page.locator(`[data-row="${index}"]`);
const at = (page: Page, index: number, col: number) => gridRow(page, index).locator(`[data-col="${col}"]`);
const head = (page: Page, name: string) => grid(page).getByRole("columnheader").getByRole("button", { name, exact: true });
/** A head's sort-and-filter button, whose name goes on to say its sort and filter. */
const slot = (page: Page, name: string) => grid(page).getByRole("button", { name: new RegExp(`^Sort and filter ${name}( · |$)`) });
const lineOf = (page: Page, index: number) => grid(page).locator(`[data-line="${index}"]`);
const grouping = (page: Page) => drawer(page).getByLabel("Group rows");
const groupBy = (page: Page, option: string) => grouping(page).selectOption({ label: option });
const panelOf = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const openPanel = async (page: Page, name: string) => {
  await slot(page, name).click();
  await expect(panelOf(page, name)).toBeVisible();
  return panelOf(page, name);
};
// A panel fades as it closes; it is gone before anything is read beneath it.
const closePanel = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.locator(".mc-popover")).toHaveCount(0);
};
const tokens = (page: Page) => drawer(page).getByRole("group", { name: "Filters" });
const shownText = (page: Page, col: number) => page.locator("[data-row]").evaluateAll((els, col) => els.map((el) => el.querySelector(`[data-col="${col}"]`)?.textContent ?? ""), col);
const marks = (page: Page, index: number) => gridRow(page, index).getByRole("img").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
const preview = (page: Page) => page.locator(".mc-preview");
const dial = (page: Page) => page.getByRole("slider", { name: "Density" });
const widths = (page: Page) => grid(page).getByRole("columnheader").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
const heights = (page: Page) => page.locator("[data-row]").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
// A closing overlay fades out, and axe reads its text mid-fade as low contrast; library-ui#951 keeps a closed tooltip mounted besides. Each check leaves closing overlays out.
const closing = "[data-exiting]";
const checked = (page: Page) => axe(page).exclude(closing).analyze();
// An open preview's panel is a dialog named only by its trigger, which is library-ui's to name.
const checkedPreviewing = (page: Page) => axe(page).exclude(closing).disableRules(["aria-dialog-name"]).analyze();

test("the tab opens quiet: horizontal heads read whole without their table's name, and each filled cell is a mark", async ({ page }) => {
  await open(page, "sample");
  await expect(grid(page).getByRole("columnheader")).toHaveText(["Paper", "sample id", "label", "amount", "note", "batch", "sample.site", "site"]);
  for (const button of await grid(page).getByRole("columnheader").getByRole("button").all()) {
    expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThan(box.height);
  }
  await expect(page.locator("[data-row]")).toHaveCount(8);
  expect(await marks(page, 0)).toEqual(["read into a value", "text", "text", "text", "text"]);
  expect(await marks(page, 1)).toEqual(["waiting for a value"]);
  expect(await marks(page, 2)).toEqual(["printed, not read"]);
  expect(await marks(page, 3)).toEqual(["gap", "gap"]);
  expect(await marks(page, 4)).toEqual(["number"]);
  expect(await marks(page, 5)).toEqual(["text"]);
  expect(await marks(page, 6)).toEqual([]);
  // At Marks a cell carries no text, and an empty cell has no button.
  expect(await page.locator("[data-row] [role=gridcell]").evaluateAll((els) => els.map((el) => el.textContent).join(""))).toBe("");
  await expect(gridRow(page, 6).getByRole("gridcell").getByRole("button")).toHaveCount(0);
  const box = (await gridRow(page, 0).getByRole("img").first().boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([14, 14]);
  expect((await checked(page)).violations).toEqual([]);
});

test("the paper column names each row's paper and stays in view as the grid scrolls sideways", async ({ page }) => {
  await open(page, "sample");
  await expect(gridRow(page, 0).getByRole("rowheader")).toHaveText("2021 Okafor");
  await dial(page).focus();
  await page.keyboard.press("End");
  const scrolled = await grid(page).evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    return el.scrollLeft;
  });
  expect(scrolled).toBeGreaterThan(0);
  const left = (await grid(page).boundingBox())!.x;
  await expect.poll(async () => Math.round((await gridRow(page, 0).getByRole("rowheader").boundingBox())!.x - left)).toBeLessThanOrEqual(1);
  expect((await checked(page)).violations).toEqual([]);
});

test("hovering or focusing a cell previews it, and Escape closes the preview before the drawer", async ({ page }) => {
  await open(page, "sample");
  await at(page, 0, 2).hover();
  await expect(preview(page)).toContainText("label");
  await expect(preview(page)).toContainText("read into a value");
  await expect(preview(page)).toContainText("Pale shade“pale one”");
  expect((await checkedPreviewing(page)).violations).toEqual([]);

  await page.mouse.move(0, 0);
  await expect(preview(page)).toHaveCount(0);
  await grouping(page).focus();
  await page.keyboard.press("Tab");
  for (const key of ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowRight", "ArrowRight", "ArrowRight"]) await page.keyboard.press(key);
  await expect(at(page, 3, 4)).toBeFocused();
  await expect(preview(page)).toContainText("Not applicable");

  await page.keyboard.press("Escape");
  await expect(preview(page)).toHaveCount(0);
  await expect(drawer(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
});

test("a click on a head opens its column to full text, and a second returns it to the dial's", async ({ page }) => {
  await open(page, "sample");
  await head(page, "note").click();
  await expect(head(page, "note")).toHaveAttribute("aria-pressed", "true");
  await expect(at(page, 5, 4)).toHaveText(long);
  await expect(at(page, 3, 4)).toHaveText("Not applicable");
  await expect(at(page, 0, 2)).toHaveText("");
  expect(await heights(page)).toEqual(Array(8).fill(20));
  expect((await checked(page)).violations).toEqual([]);

  await head(page, "note").click();
  await expect(head(page, "note")).toHaveAttribute("aria-pressed", "false");
  await expect(at(page, 5, 4)).toHaveText("");
});

test("the dial takes the whole table from marks to short values to full text, no column narrowing and every row one line", async ({ page }) => {
  await open(page, "sample");
  const marked = await widths(page);
  await dial(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(dial(page)).toHaveAttribute("aria-valuetext", "Short values");
  await expect(at(page, 0, 2)).toHaveText("Pale shade");
  await expect(at(page, 7, 2)).toHaveText("Pale shade, Deep shade");
  await expect(at(page, 2, 2)).toHaveText("“the printed shade”");
  const short = await widths(page);
  short.forEach((width, i) => expect(width).toBeGreaterThanOrEqual(marked[i]));
  expect(await heights(page)).toEqual(Array(8).fill(20));

  await page.keyboard.press("ArrowRight");
  await expect(dial(page)).toHaveAttribute("aria-valuetext", "Full text");
  await expect(at(page, 0, 2)).toHaveText("Pale shade“pale one”");
  await expect(at(page, 7, 2)).toHaveText("Pale shade, Deep shade“pale one, deep one”");
  (await widths(page)).forEach((width, i) => expect(width).toBeGreaterThanOrEqual(short[i]));
  expect(await heights(page)).toEqual(Array(8).fill(20));
  // The long text keeps to its line, clipped.
  expect(await at(page, 5, 4).evaluate((el) => el.querySelector("span")!.scrollWidth > el.querySelector("span")!.clientWidth)).toBe(true);
  expect((await checked(page)).violations).toEqual([]);
});

test("the grid is one tab stop whose arrows move a cell at a time, and the head the row above the first", async ({ page }) => {
  await open(page, "sample");
  await grouping(page).focus();
  await page.keyboard.press("Tab");
  await expect(at(page, 0, 1)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(at(page, 2, 1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(at(page, 2, 7)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(at(page, 2, 0)).toBeFocused();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowUp");
  await expect(grid(page).locator('[data-head] [data-col="0"]')).toBeFocused();
  // The paper's head is two stops, its name and then its slot; every other is three, its name, its slot and its pin.
  await page.keyboard.press("ArrowRight");
  await expect(slot(page, "Paper")).toBeFocused();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
  await expect(head(page, "note")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(head(page, "note")).toHaveAttribute("aria-pressed", "true");
  // Tab leaves the grid in one step, and returns to the cell it left.
  await page.keyboard.press("Shift+Tab");
  await expect(grouping(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(head(page, "note")).toBeFocused();
  expect((await checked(page)).violations).toEqual([]);
});

test("Home and ArrowUp to the head scroll the grid back on their own axis alone, and modified arrows are left to the browser", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await open(page, "sample");
  await dial(page).focus();
  await page.keyboard.press("End");
  await at(page, 5, 4).focus();
  const panel = drawer(page).getByRole("tabpanel");
  // The page is still before it is read.
  let last = -1;
  await expect.poll(async () => last === (last = await page.evaluate(() => window.scrollY))).toBe(true);
  const before = last;
  const panelBefore = await panel.evaluate((el) => el.scrollTop);
  const scrolled = await grid(page).evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    el.scrollTop = el.scrollHeight;
    return [el.scrollLeft, el.scrollTop];
  });
  expect(scrolled.every((by) => by > 0)).toBe(true);

  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(at(page, 5, 4)).toBeFocused();
  // Up to the head scrolls the grid to its top, and sideways only by what shows the head.
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowUp");
  await expect(head(page, "note")).toBeFocused();
  await expect(head(page, "note")).toBeInViewport();
  expect(await grid(page).evaluate((el) => el.scrollTop)).toBe(0);
  // Home scrolls the grid to its start.
  await grid(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await expect(at(page, 0, 0)).toBeFocused();
  expect(await grid(page).evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([0, 0]);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  expect(await panel.evaluate((el) => el.scrollTop)).toBe(panelBefore);
});

test("5,000 rows draw under 100 row elements, scroll to the last, and Ctrl+End focuses it", async ({ page }) => {
  await open(page, "reading");
  await expect(drawer(page).getByRole("heading")).toHaveText("reading · 5,000 rows");
  expect(await page.locator("[data-row]").count()).toBeLessThan(100);
  await expect(gridRow(page, 0).getByRole("rowheader")).toHaveText("2019 Lindqvist");
  // A name longer than a head holds clips, and its preview names it whole.
  const longHead = head(page, "measured concentration at baseline");
  expect(await longHead.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await longHead.hover();
  await expect(page.locator(".mc-preview [data-details] > span").first()).toHaveText("measured concentration at baseline");

  await grid(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(gridRow(page, 4999)).toBeVisible();
  expect(await page.locator("[data-row]").count()).toBeLessThan(100);
  // The tab stop's row, the first, stays drawn; the rows after it are not.
  await expect(gridRow(page, 0)).toHaveCount(1);
  await expect(gridRow(page, 1)).toHaveCount(0);

  await grid(page).evaluate((el) => (el.scrollTop = 0));
  await at(page, 0, 1).focus();
  await page.keyboard.press("Control+End");
  await expect(at(page, 4999, 1)).toBeFocused();
  await expect(at(page, 4999, 1)).toBeInViewport();
  // The cell sits clear of the sticky head.
  const headBox = (await grid(page).locator("[data-head]").boundingBox())!;
  expect((await at(page, 4999, 1).boundingBox())!.y).toBeGreaterThanOrEqual(headBox.y + headBox.height);
  expect(await page.locator("[data-row]").count()).toBeLessThan(100);
  expect((await checkedPreviewing(page)).violations).toEqual([]);
});

test("the rows group by a vocabulary field under heads with their counts, No value last, a row of two values under each", async ({ page }) => {
  await open(page, "sample");
  await groupBy(page, "label");
  const groups = page.locator("[data-group]");
  await expect(groups).toHaveText(["Deep shade · 1 row", "Pale shade · 2 rows", "No value · 6 rows"]);
  // The two-shade row sits under both its values.
  await expect(lineOf(page, 1).getByRole("rowheader")).toHaveText("2021 Okafor");
  expect(await grid(page).locator("[data-line]").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))).toEqual(Array(12).fill(20));
  await expect(grid(page)).toHaveAttribute("aria-rowcount", "13");
  await expect(groups.first().getByRole("rowheader")).toHaveAttribute("aria-colspan", "8");
  // A group head is a stop that keeps the column moved through it.
  await grouping(page).focus();
  await page.keyboard.press("Tab");
  await expect(groups.first().getByRole("rowheader")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(at(page, 1, 1)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(groups.nth(1).getByRole("rowheader")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(at(page, 3, 2)).toBeFocused();
  expect((await checked(page)).violations).toEqual([]);

  await groupBy(page, "None");
  await expect(groups).toHaveCount(0);
  await expect(page.locator("[data-row]")).toHaveCount(8);
});

test("grouping 5,000 rows by paper still draws under 100 lines to the last", async ({ page }) => {
  await open(page, "reading");
  await groupBy(page, "Paper");
  await expect(page.locator("[data-group]").first()).toHaveText("2019 Lindqvist · 5,000 rows");
  await at(page, 1, 1).focus();
  await page.keyboard.press("Control+End");
  await expect(at(page, 5000, 1)).toBeFocused();
  expect(await grid(page).locator("[data-line]").count()).toBeLessThan(100);
});

test("each column sorts up or down from its panel, gaps and empties last either way", async ({ page }) => {
  await open(page, "sample");
  await dial(page).fill("1");
  const panel = await openPanel(page, "amount");
  await panel.getByRole("radio", { name: "Ascending" }).check();
  expect((await shownText(page, 3)).slice(0, 4)).toEqual(["2", "12", "n", ""]);
  await expect(grid(page).getByRole("columnheader", { name: /^amount/ })).toHaveAttribute("aria-sort", "ascending");
  expect((await checked(page)).violations).toEqual([]);
  await panel.getByRole("radio", { name: "Descending" }).check();
  expect((await shownText(page, 3)).slice(0, 4)).toEqual(["n", "12", "2", ""]);
  await closePanel(page);
  await expect(slot(page, "amount")).toBeFocused();
  // A click on the name still opens the column, and never sorts.
  await head(page, "amount").click();
  await expect(head(page, "amount")).toHaveAttribute("aria-pressed", "true");
  await expect(grid(page).getByRole("columnheader", { name: /^amount/ })).toHaveAttribute("aria-sort", "descending");
  expect((await checked(page)).violations).toEqual([]);
});

test("a filter narrows the rows and every other column's counts, shows as a token, and its removal restores them", async ({ page }) => {
  await open(page, "sample");
  const note = await openPanel(page, "note");
  await note.getByRole("checkbox", { name: "gap" }).check();
  await closePanel(page);
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await expect(tokens(page).getByText("note: gap")).toBeVisible();
  await expect(page.getByTestId("rows-shown")).toHaveText("Showing 1 of 8 rows");
  await expect(slot(page, "note").locator("svg.fill-current")).toHaveCount(1);
  const label = await openPanel(page, "label");
  await expect(label.getByRole("checkbox", { name: "gap" })).toHaveAccessibleDescription("1");
  await expect(label.getByRole("checkbox", { name: "read into a value" })).toHaveAccessibleDescription("0");
  // A column's own filter never narrows its counts.
  await closePanel(page);
  await expect((await openPanel(page, "note")).getByRole("checkbox", { name: "Empty" })).toHaveAccessibleDescription("6");
  await closePanel(page);

  await tokens(page).getByRole("button", { name: /^Remove filter/ }).click();
  await expect(tokens(page)).toHaveCount(0);
  await expect(page.locator("[data-row]")).toHaveCount(8);
  // Focus goes back to the grid's tab stop, the slot the last panel closed to.
  await expect(slot(page, "note")).toBeFocused();
  expect((await checked(page)).violations).toEqual([]);
});

test("a chosen value past the first 50 stays in its panel when the search misses it, and unchecks from there", async ({ page }) => {
  await open(page, "reading");
  const panel = await openPanel(page, "value");
  const search = panel.getByRole("searchbox", { name: "Find a value" });
  await search.fill("4999");
  await panel.getByRole("checkbox", { name: "4999", exact: true }).check();
  await search.fill("no such value");
  await expect(panel.getByRole("group", { name: "Values" }).getByRole("checkbox")).toHaveCount(1);
  // Unchecked, it is only a miss of the search, so it leaves the list.
  await panel.getByRole("checkbox", { name: "4999", exact: true }).click();
  await expect(panel.getByText("No value matches.")).toBeVisible();
  await closePanel(page);
  await expect(tokens(page)).toHaveCount(0);
  await expect(page.locator("[data-row]").first()).toBeVisible();
});

test("the paper column filters by paper with a token of its own", async ({ page }) => {
  await open(page, "visit");
  await expect(page.locator("[data-row]")).toHaveCount(3);
  const panel = await openPanel(page, "Paper");
  await expect(panel.getByRole("checkbox")).toHaveCount(2);
  await panel.getByRole("checkbox", { name: "2021 Okafor" }).check();
  await closePanel(page);
  await expect(tokens(page).getByText("Paper: 2021 Okafor")).toBeVisible();
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await expect(gridRow(page, 0).getByRole("rowheader")).toHaveText("2021 Okafor");
  expect((await checked(page)).violations).toEqual([]);
});

test("the filters clear when the drawer shows another table", async ({ page }) => {
  await open(page, "sample");
  await (await openPanel(page, "note")).getByRole("checkbox", { name: "Empty" }).check();
  await closePanel(page);
  await expect(tokens(page)).toBeVisible();
  await page.locator('button[data-table="reading"]').click();
  await page.locator('button[data-table="sample"]').click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await expect(tokens(page)).toHaveCount(0);
  await expect(page.locator("[data-row]")).toHaveCount(8);
  expect((await checked(page)).violations).toEqual([]);
});

test("the keyboard reaches a slot after its name, opens its panel, and Escape closes the panel before the drawer", async ({ page }) => {
  await open(page, "sample");
  await grouping(page).focus();
  await page.keyboard.press("Tab");
  await expect(at(page, 0, 1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(head(page, "sample id")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(slot(page, "sample id")).toBeFocused();
  await page.keyboard.press("Enter");
  const panel = panelOf(page, "sample id");
  await expect(panel).toBeVisible();
  // Arrows inside the panel are its own.
  await panel.getByRole("radio", { name: "None" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(panel.getByRole("radio", { name: "Ascending" })).toBeFocused();
  await closePanel(page);
  await expect(drawer(page)).toBeVisible();
  await expect(slot(page, "sample id")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(at(page, 0, 1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
});

test("filters that leave no row say so, and Clear filters restores them", async ({ page }) => {
  await open(page, "sample");
  await (await openPanel(page, "amount")).getByRole("checkbox", { name: "2", exact: true }).check();
  await closePanel(page);
  await (await openPanel(page, "note")).getByRole("checkbox", { name: "gap" }).check();
  await closePanel(page);
  await expect(page.locator("[data-row]")).toHaveCount(0);
  await expect(drawer(page).getByText("No row matches these filters.")).toBeVisible();
  await expect(grid(page).getByRole("columnheader")).toHaveCount(8);
  expect((await checked(page)).violations).toEqual([]);
  // The bar's and the empty grid's buttons say the one act in the one word.
  await expect(drawer(page).getByRole("button", { name: "Clear filters" })).toHaveCount(2);
  await drawer(page).getByRole("button", { name: "Clear filters" }).last().click();
  await expect(page.locator("[data-row]")).toHaveCount(8);
});

test("Mapping keeps its list and graph side by side in the drawer's flex panel, and only its own panel is shown", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator('button[data-table="sample"]').click();
  const panel = drawer(page).getByRole("tabpanel");
  await expect(panel).toHaveCount(1);
  const list = (await panel.locator("[data-entry]").first().boundingBox())!;
  const right = (await panel.locator('[data-testid="mapping-graph"], [data-testid="mapping-graph-empty"]').first().boundingBox())!;
  expect(right.x).toBeGreaterThan(list.x + list.width);
  expect(Math.abs(right.y - list.y)).toBeLessThan(40);
});

test("a field reads the same in its Rows head, the head's sort-and-filter name and its Mapping entry", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator('button[data-table="sample"]').click();
  const entry = drawer(page).getByRole("tabpanel").locator('[data-entry="sample_id"]');
  const mapped = (await entry.textContent())!;
  expect(mapped).toBe("sample id");
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await expect(head(page, mapped)).toBeVisible();
  await expect(slot(page, mapped)).toHaveAccessibleName(`Sort and filter ${mapped}`);
  await head(page, mapped).hover();
  await expect(page.locator(".mc-preview [data-details] > span").first()).toHaveText(mapped);
});

const including = (page: Page) => drawer(page).getByRole("checkbox", { name: "Include parent tables" });
const band = (page: Page) => grid(page).locator("[data-band] > span");
const heads = (page: Page) => grid(page).getByRole("columnheader").getByRole("button").evaluateAll((els) => els.filter((el) => el.hasAttribute("data-col")).map((el) => el.textContent));

test("parent tables are off by default, and a root table offers none", async ({ page }) => {
  await open(page, "core");
  await expect(including(page)).not.toBeChecked();
  expect(await heads(page)).toEqual(["core id", "depth"]);
  await expect(band(page)).toHaveCount(0);
  expect((await checked(page)).violations).toEqual([]);
  await page.locator('button[data-table="site"]').click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await expect(grid(page)).toBeVisible();
  await expect(including(page)).toHaveCount(0);
});

test("including parent tables adds each ancestor's columns under its name, from each row's own chain", async ({ page }) => {
  await open(page, "core");
  await including(page).check();
  await expect(band(page)).toHaveText(["", "core", "plot", "site"]);
  expect(await heads(page)).toEqual(["core id", "depth", "plot id", "cover", "site id", "name"]);
  await expect(grid(page).getByRole("columnheader").nth(3)).toHaveAccessibleName(/^plot, plot id/);
  await expect(page.locator("[data-row]")).toHaveCount(4);
  await dial(page).fill("1");
  expect(await shownText(page, 6)).toEqual(["North", "South", "", "North"]);
  expect(await shownText(page, 4)).toEqual(["Pale shade", "Deep shade", "", "Pale shade"]);
  // The core with no plot keeps its place with its ancestor cells empty.
  await expect(at(page, 2, 2)).toHaveText("30");
  await expect(gridRow(page, 2).getByRole("gridcell").getByRole("button")).toHaveCount(2);
  await expect(grid(page)).not.toContainText("F1");
  expect((await checked(page)).violations).toEqual([]);
});

test("the tools reach parent tables' columns, each named by its table outside its head", async ({ page }) => {
  await open(page, "core");
  await including(page).check();
  await dial(page).fill("1");
  const name = await openPanel(page, "site · name");
  await name.getByRole("radio", { name: "Descending" }).check();
  expect(await shownText(page, 1)).toEqual(["C2", "C1", "C4", "C3"]);
  await page.keyboard.press("Escape");
  await groupBy(page, "plot · cover");
  await expect(page.locator("[data-group]")).toHaveText(["Deep shade · 1 row", "Pale shade · 2 rows", "No value · 1 row"]);
  await groupBy(page, "None");
  await (await openPanel(page, "site · name")).getByRole("checkbox", { name: "North" }).check();
  await page.keyboard.press("Escape");
  await expect(tokens(page).getByText("site · name: North")).toBeVisible();
  await expect(page.locator("[data-row]")).toHaveCount(2);
  expect((await checked(page)).violations).toEqual([]);
});

test("turning parent tables off removes the tools on their columns and says what went", async ({ page }) => {
  await open(page, "core");
  await including(page).check();
  await dial(page).fill("1");
  await (await openPanel(page, "site · name")).getByRole("checkbox", { name: "North" }).check();
  await page.keyboard.press("Escape");
  await (await openPanel(page, "plot · cover")).getByRole("checkbox", { name: "Pale shade" }).check();
  await page.keyboard.press("Escape");
  await (await openPanel(page, "core · depth")).getByRole("checkbox", { name: "10" }).check();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-row]")).toHaveCount(1);

  await including(page).uncheck();
  await expect(including(page)).toBeFocused();
  await expect(drawer(page).getByRole("status")).toHaveText("Removed 2 filters on parent tables' columns.");
  await expect(tokens(page).getByRole("button", { name: /^Remove filter/ })).toHaveCount(1);
  await expect(tokens(page)).toContainText("depth: 10");
  await expect(page.locator("[data-row]")).toHaveCount(1);
  expect(await heads(page)).toEqual(["core id", "depth"]);
  expect((await checked(page)).violations).toEqual([]);
  // The next change to the tools clears what was said.
  await tokens(page).getByRole("button", { name: /^Remove filter/ }).click();
  await expect(drawer(page).getByRole("status")).toHaveText("");
});

test("5,000 joined rows draw under 100 row elements, and Ctrl+End focuses the last with its ancestor cell marked", async ({ page }) => {
  await open(page, "point");
  await including(page).check();
  expect(await page.locator("[data-row]").count()).toBeLessThan(100);
  await at(page, 0, 1).click();
  await page.keyboard.press("Control+End");
  await expect(at(page, 4999, 1)).toBeFocused();
  expect(await page.locator("[data-row]").count()).toBeLessThan(100);
  expect(await marks(page, 4999)).toEqual(["text", "text", "read into a value", "text", "text"]);
  expect((await checked(page)).violations).toEqual([]);
});

const tray = (page: Page) => drawer(page).getByRole("region", { name: "Compare" });
const pin = (page: Page, name: string) => grid(page).getByRole("button", { name: `Pin ${name} to compare`, exact: true });
const unpin = (page: Page, name: string) => tray(page).getByRole("button", { name: `Unpin ${name}`, exact: true });
const trayLine = (page: Page, name: string) => tray(page).locator("[data-field]").filter({ has: page.getByRole("rowheader", { name }) });
const only = (page: Page) => tray(page).getByRole("checkbox", { name: "Only fields that differ" });
const V1 = "2021 Okafor · v1";
const V2 = "2019 Lindqvist · v2";
const V3 = "2019 Lindqvist · v3";

test("there is no tray and no row panel until a pin, and the grid takes the tab's width", async ({ page }) => {
  await open(page, "sample");
  await expect(tray(page)).toHaveCount(0);
  await expect(page.getByTestId("row-panel")).toHaveCount(0);
  const tab = (await page.getByTestId("rows-tab").boundingBox())!;
  expect(Math.abs((await grid(page).boundingBox())!.width - tab.width)).toBeLessThan(2);
  await expect(gridRow(page, 0)).not.toHaveAttribute("aria-selected");
  expect((await checked(page)).violations).toEqual([]);
});

test("pinned rows stand side by side in the tray, a line per filled field at full text", async ({ page }) => {
  await open(page, "visit");
  await pin(page, V1).click();
  await expect(pin(page, V1)).toHaveAttribute("aria-pressed", "true");
  await expect(gridRow(page, 0)).toHaveClass(/bg-mc-tint-blue-fill/);
  await pin(page, V2).click();
  await expect(tray(page).getByRole("columnheader")).toHaveText(["Field", V1, V2]);
  await expect(tray(page).getByRole("heading")).toHaveText("Compare · 2 rows · 0 columns pinned");
  await expect(tray(page).locator("[data-field]")).toHaveCount(3);
  await expect(trayLine(page, "label").getByRole("cell")).toHaveText(["Pale shade“pale one”", "Pale shade“pale”"]);
  await expect(gridRow(page, 2)).not.toHaveClass(/bg-mc-tint-blue-fill/);
  expect((await checked(page)).violations).toEqual([]);
});

test("a field the pinned rows read differently says so, and Only fields that differ leaves those", async ({ page }) => {
  await open(page, "visit");
  await pin(page, V1).click();
  await pin(page, V2).click();
  await expect(trayLine(page, "label")).toContainText("differs");
  await expect(trayLine(page, "note")).not.toContainText("differs");
  await only(page).check();
  await expect(tray(page).locator("[data-field]")).toHaveCount(2);
  await expect(tray(page).getByTestId("differing")).toHaveText("2 of 3 fields");
  expect((await checked(page)).violations).toEqual([]);
  // The choice holds while pins come and go.
  await unpin(page, V1).click();
  await pin(page, V3).click();
  await expect(only(page)).toBeChecked();
  await expect(tray(page)).toContainText("No field differs among these rows.");
  await expect(tray(page).getByTestId("differing")).toHaveText("0 of 3 fields");
});

test("a pinned row that fills no field says the row has no field to show, whatever the only-differing choice", async ({ page }) => {
  await open(page, "sample");
  const empty = "2021 Okafor · empty-row";
  await pin(page, empty).click();
  await expect(tray(page).locator("[data-field]")).toHaveCount(0);
  await expect(tray(page)).toContainText("This row has no field to show.");
  await expect(tray(page)).not.toContainText("No field differs");
  // The choice, made while two rows are pinned, holds when one is left.
  await pin(page, "2021 Okafor · read-row").click();
  await only(page).check();
  await unpin(page, "2021 Okafor · read-row").click();
  await expect(only(page)).toHaveCount(0);
  await expect(tray(page)).toContainText("This row has no field to show.");
  await expect(tray(page)).not.toContainText("No field differs");
});

test("a pinned column reads the grid's rows in view at full text, and follows the grid's scroll", async ({ page }) => {
  await open(page, "reading");
  await pin(page, "value").click();
  await expect(pin(page, "value")).toHaveAttribute("aria-pressed", "true");
  const viewed = tray(page).locator("[data-viewed]");
  await expect(viewed.first().getByRole("rowheader")).toHaveText("2019 Lindqvist · r0");
  await expect(viewed.first().getByRole("cell")).toHaveText("0");
  await expect(tray(page)).toContainText(/Rows 1–\d+ of 5,000 in view/);
  const count = await viewed.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(100);
  await grid(page).evaluate((el) => (el.scrollTop = 2000 * 20));
  await expect(viewed.first().getByRole("rowheader")).not.toHaveText("2019 Lindqvist · r0");
  await expect(tray(page)).toContainText(/Rows 2,00\d–/);
  expect(await viewed.count()).toBeLessThan(100);
  expect((await checked(page)).violations).toEqual([]);
});

test("an unpin moves focus to the next, the last takes the tray away, and Clear the tray empties it", async ({ page }) => {
  await open(page, "visit");
  await pin(page, V1).click();
  await pin(page, V2).click();
  await pin(page, "label").click();
  await expect(tray(page).getByRole("heading")).toHaveText("Compare · 2 rows · 1 column pinned");
  await unpin(page, V1).click();
  await expect(unpin(page, V2)).toBeFocused();
  await expect(pin(page, V1)).toHaveAttribute("aria-pressed", "false");
  // The table's pin unpins a column too.
  await pin(page, "label").click();
  await expect(tray(page).locator("[data-pane=columns]")).toHaveCount(0);
  await unpin(page, V2).click();
  await expect(tray(page)).toHaveCount(0);
  await expect(pin(page, "label")).toBeFocused();

  await pin(page, V1).click();
  await pin(page, V2).click();
  await tray(page).getByRole("button", { name: "Clear the tray" }).click();
  await expect(tray(page)).toHaveCount(0);
  await expect(pin(page, V2)).toBeFocused();
  expect((await checked(page)).violations).toEqual([]);
});

test("a filter never unpins: a hidden pinned row stays, marked, Mapping keeps the pins and another table clears them", async ({ page }) => {
  await open(page, "visit");
  await pin(page, V1).click();
  await (await openPanel(page, "Paper")).getByRole("checkbox", { name: "2019 Lindqvist" }).check();
  await closePanel(page);
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await expect(tray(page).getByRole("columnheader", { name: V1 })).toContainText("Hidden by a filter");
  // Escape returns focus to the slot, whose Tooltip then lies over the chips and takes a click (library-ui#941), so the chip's
  // remove is pressed from the keyboard.
  await tokens(page).getByRole("button", { name: /^Remove filter/ }).press("Enter");
  await expect(tray(page).getByRole("columnheader", { name: V1 })).not.toContainText("Hidden by a filter");

  await page.getByRole("button", { name: "Papers · 2 of 2 shown" }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "2021 Okafor" }).uncheck();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await expect(tray(page).getByRole("columnheader", { name: V1 })).toContainText("Hidden by a filter");
  expect((await checked(page)).violations).toEqual([]);

  await drawer(page).getByRole("tab", { name: "Mapping" }).click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await expect(tray(page).getByRole("columnheader")).toHaveText(["Field", `${V1}Hidden by a filter`]);
  await page.locator('button[data-table="reading"]').click();
  await page.locator('button[data-table="visit"]').click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await expect(grid(page)).toBeVisible();
  await expect(tray(page)).toHaveCount(0);
});

// library-ui#941: the slot's Tooltip, shown as Escape returns focus to the slot, lies over the chips and takes the click.
test.fixme("a click on a chip's remove control lands after Escape returns focus to the slot", async ({ page }) => {
  await open(page, "visit");
  await (await openPanel(page, "Paper")).getByRole("checkbox", { name: "2019 Lindqvist" }).check();
  await closePanel(page);
  await expect(slot(page, "Paper")).toBeFocused();
  await tokens(page).getByRole("button", { name: /^Remove filter/ }).click();
  await expect(tokens(page)).toHaveCount(0);
});

test("turning parent tables off drops the pins on their columns, and says so with the filters", async ({ page }) => {
  await open(page, "core");
  await including(page).check();
  await pin(page, "site · name").click();
  await pin(page, "core · depth").click();
  await (await openPanel(page, "site · name")).getByRole("checkbox", { name: "North" }).check();
  await closePanel(page);
  await expect(tray(page).locator("[data-pane=columns]").getByRole("columnheader")).toHaveText(["Paper", "site · name", "core · depth"]);
  await including(page).uncheck();
  await expect(drawer(page).getByRole("status")).toHaveText("Removed 1 filter and 1 pin on parent tables' columns.");
  await expect(tray(page).locator("[data-pane=columns]").getByRole("columnheader")).toHaveText(["Paper", "depth"]);
  expect((await checked(page)).violations).toEqual([]);
});

test("the keyboard pins a row from its paper cell and a column from its head, and Tab reaches the tray", async ({ page }) => {
  await open(page, "visit");
  await grouping(page).focus();
  await page.keyboard.press("Tab");
  await expect(at(page, 0, 1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(pin(page, V1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(pin(page, V1)).toHaveAttribute("aria-pressed", "true");
  await expect(pin(page, V1)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press(" ");
  await expect(pin(page, V2)).toHaveAttribute("aria-pressed", "true");
  for (const key of ["ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowRight", "ArrowRight"]) await page.keyboard.press(key);
  await expect(pin(page, "label")).toBeFocused();
  await page.keyboard.press(" ");
  await expect(pin(page, "label")).toHaveAttribute("aria-pressed", "true");
  // ArrowDown from a pin goes to its column's first cell.
  await page.keyboard.press("ArrowDown");
  await expect(at(page, 0, 2)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(only(page)).toBeFocused();
  expect((await checked(page)).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
});
