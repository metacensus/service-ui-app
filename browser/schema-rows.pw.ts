import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1280, height: 1000 } });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string, rest: Record<string, unknown> = {}) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", ...rest });

// "label" reads the printed field "label_printed" and holds the vocabulary "shades".
const sample = {
  name: "sample",
  parent: "",
  key: ["sample_id"],
  fields: [field("sample_id"), field("label_printed"), field("label", { printedField: "label_printed", vocabulary: "shades" }), field("amount"), field("note")],
};
const reading = { name: "reading", parent: "", key: ["reading_id"], fields: [field("reading_id"), field("value")] };
const frame = { version: "s001", sha256: "sha256:11fa67f990", entities: [sample, reading] };
const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [],
  papers: ["p1", "p2"].map((paperId) => ({ paperId, publicationFileId: "f1", inputSha256: "" })),
  frames: [frame],
};

const value = (kind: string, rest: Record<string, unknown> = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...rest });
const text = (t: string) => value("Text", { text: t });
const term = (id: string, printed: string) => value("Term", { term: { vocabulary: "shades", id, printed } });
const missing = (reason: string) => value("Missing", { missing: reason });
const cell = (name: string, ...values: unknown[]) => ({ field: name, values });
const row = (entity: string, key: string, cells: unknown[]) => ({ entity, key, parentKey: "", cells });

// One row per mark, then a row of nothing.
const sampleRows = [
  row("sample", "read-row", [cell("label", term("a", "pale one")), cell("amount", text("n"))]),
  row("sample", "waiting-row", [cell("label", term("", "an unlisted shade"))]),
  row("sample", "printed-row", [cell("label", missing("not_reported")), cell("label_printed", text("the printed shade"))]),
  row("sample", "gap-row", [cell("label", missing("not_reported")), cell("note", missing("not_applicable"))]),
  row("sample", "number-row", [cell("amount", value("Number", { number: "12" }))]),
  row("sample", "text-row", [cell("note", text("free words"))]),
  row("sample", "empty-row", []),
];
const manyRows = Array.from({ length: 5000 }, (_, i) => row("reading", `r${i}`, [cell("value", value("Number", { number: String(i) }))]));
const results = [
  { id: "res1", paperId: "p1", schemaVersion: "s001", rows: sampleRows },
  { id: "res2", paperId: "p2", schemaVersion: "s001", rows: manyRows },
].map((result) => ({ ...result, topicId: "t1", runId: "r1", evidence: [] }));

const serve = async (page: Page) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) =>
    route.fulfill(json({ items: [{ name: "shades", entries: [{ id: "a", label: "Pale shade", aliases: [] }], retired: [] }] })),
  );
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: r.schemaVersion, rows: r.rows.length })) })),
  );
  for (const result of results) await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: ["p1", "p2"].map((id) => ({ id, topicId: "t1", publicationId: `pub-${id}`, authorId: "u1", publication: { id: `pub-${id}`, title: `Paper ${id}`, published: "", authors: [] } })) })),
  );
};

const drawer = (page: Page) => page.getByTestId("table-drawer");
const open = async (page: Page, table: string) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator(`button[data-table="${table}"]`).click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await expect(page.getByTestId("rows-grid")).toBeVisible();
};
const gridRow = (page: Page, index: number) => page.locator(`[data-row="${index}"]`);
const marks = (page: Page, index: number) => gridRow(page, index).getByRole("img").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));

test("a row is one mark per cell, a column per field with its printed field folded in, and an empty cell draws none", async ({ page }) => {
  await open(page, "sample");
  await expect(page.getByTestId("rows-grid").getByRole("columnheader")).toHaveText(["Row", "sample_id", "label", "amount", "note"]);
  await expect(page.locator("[data-row]")).toHaveCount(7);
  expect(await marks(page, 0)).toEqual(["read into a value", "text"]);
  expect(await marks(page, 1)).toEqual(["waiting for a value"]);
  expect(await marks(page, 2)).toEqual(["printed, not read"]);
  expect(await marks(page, 3)).toEqual(["gap with a reason", "gap with a reason"]);
  expect(await marks(page, 4)).toEqual(["number"]);
  expect(await marks(page, 5)).toEqual(["text"]);
  expect(await marks(page, 6)).toEqual([]);
  // The grid ends above the key strip, which the drawer leaves room for.
  const grid = (await page.getByTestId("rows-grid").boundingBox())!;
  const strip = (await page.locator("[data-key-strip]").boundingBox())!;
  expect(grid.y + grid.height).toBeLessThanOrEqual(strip.y);
  expect(grid.height).toBeGreaterThan(150);
  // A mark is drawn at 14px and the cell carries no text.
  const box = (await gridRow(page, 0).getByRole("img").first().boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([14, 14]);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("pointing at a row shows its values beside the grid, and a click keeps them until another click", async ({ page }) => {
  await open(page, "sample");
  const panel = page.getByTestId("row-panel");
  await expect(panel).toContainText("Point at a row to see its values.");

  await gridRow(page, 0).hover();
  // A value by its label, with the wording it was printed as in quotes.
  await expect(panel.locator('[data-column="label"]')).toHaveText("labelPale shade“pale one”");
  await expect(panel.locator('[data-column="amount"]')).toHaveText("amountn");
  const wording = panel.locator('[data-column="label"] dd span').nth(1);
  await expect(wording).toHaveClass(/text-mc-code/);

  await gridRow(page, 2).hover();
  await expect(panel.locator('[data-column="label"]')).toHaveText("label“the printed shade”");
  await gridRow(page, 3).hover();
  await expect(panel.locator('[data-column="label"]')).toHaveText("labelnot_reported");
  await expect(panel.locator('[data-column="note"]')).toHaveText("notenot_applicable");

  await gridRow(page, 4).click();
  await expect(gridRow(page, 4)).toHaveAttribute("data-pinned", "true");
  await page.mouse.move(0, 0);
  await expect(panel.locator('[data-column="amount"]')).toHaveText("amount12");
  await gridRow(page, 5).click();
  await expect(gridRow(page, 4)).toHaveAttribute("data-pinned", "false");
  await expect(panel.locator('[data-column="note"]')).toHaveText("notefree words");

  // The grid takes the arrow keys from its focus, even with the mouse resting over a row, and names the kept row.
  await expect(panel).toHaveAttribute("aria-live", "polite");
  await page.getByTestId("rows-grid").focus();
  await gridRow(page, 0).hover();
  await page.keyboard.press("ArrowUp");
  await expect(gridRow(page, 4)).toHaveAttribute("data-pinned", "true");
  await expect(gridRow(page, 4)).toHaveAttribute("aria-selected", "true");
  const id = await gridRow(page, 4).getAttribute("id");
  await expect(page.getByTestId("rows-grid")).toHaveAttribute("aria-activedescendant", id!);
  await expect(panel.locator('[data-column="amount"]')).toHaveText("amount12");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("5,000 rows draw under 100 row elements, and the grid scrolls to the last", async ({ page }) => {
  await open(page, "reading");
  await expect(page.getByTestId("table-drawer").getByRole("heading")).toHaveText("Reading · 5,000 rows");
  expect(await page.locator("[data-row]").count()).toBeLessThan(100);
  await expect(gridRow(page, 0)).toBeVisible();

  await page.getByTestId("rows-grid").evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(gridRow(page, 4999)).toBeVisible();
  expect(await page.locator("[data-row]").count()).toBeLessThan(100);
  await expect(gridRow(page, 0)).toHaveCount(0);
  await gridRow(page, 4999).click();
  await expect(page.getByTestId("row-panel")).toContainText("Row 5,000");
  expect((await axe(page).analyze()).violations).toEqual([]);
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
