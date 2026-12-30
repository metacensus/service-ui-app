import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { NAMES, SPEC, TITLES, compareFixture } from "../src/features/workbench/compare/fixtures";
import { createFake } from "../src/features/workbench/fake/fake";
import { papersOf } from "../src/features/workbench/fake/papers";
import { serveFake } from "../src/features/workbench/fake/serve";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

/** Opens the exploration of three results, its third revision not yet run. */
async function open(page: Page) {
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papersOf(TITLES) }) }),
  );
  await serveFake(page, createFake({ fixture: compareFixture() }));
  await page.goto(`/topics/t1/topic-workbench/${SPEC}`);
  const canvas = page.getByRole("region", { name: "Canvas" });
  const shelf = canvas.getByRole("tablist", { name: "Results" });
  await expect(shelf.getByRole("tab")).toHaveCount(4);
  return { canvas, shelf, picks: canvas.getByRole("group", { name: "Results to compare" }) };
}

/** Whether each plot's figure scrolls sideways. */
const figuresScroll = (comparison: ReturnType<Page["locator"]>) =>
  comparison.locator(".mc-chart-plot").evaluateAll((figures) => figures.map((figure) => figure.scrollWidth > figure.clientWidth));

test("a Draft tab stands for the latest revision while the result in view ran from another", async ({ page }) => {
  const { canvas, shelf } = await open(page);
  await expect(shelf.getByRole("tab")).toHaveText([/Result 1 · Random effects \(REML\)/, /Result 2 · Fixed effect/, /Result 3 · Fixed effect.*Not poolable/, /Draft.*rev 3 · not run/]);
  await expect(shelf.getByRole("tab", { selected: true })).toContainText("Result 3");

  await shelf.getByRole("tab", { name: /Draft/ }).click();
  await expect(shelf.getByRole("tab", { selected: true })).toContainText("Draft");
  await expect(canvas.getByRole("heading", { name: "Data and model" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a tab's checkbox shows on hover or focus; two ticked compare, and Close comparison returns the result", async ({ page }) => {
  const { canvas, shelf, picks } = await open(page);
  const first = picks.getByRole("checkbox", { exact: true, name: "Compare Result 1" });
  const shown = first.locator("xpath=..");
  await expect(shown).toHaveCSS("opacity", "0");
  await shelf.getByRole("tab", { name: /Result 1/ }).hover();
  await expect(shown).toHaveCSS("opacity", "1");

  const compare = canvas.getByRole("button", { name: "Compare", exact: true });
  await expect(compare).toBeDisabled();
  await first.check();
  await picks.getByRole("checkbox", { exact: true, name: "Compare Result 2" }).check();
  await expect(picks.getByRole("checkbox", { exact: true, name: "Compare Result 3" })).toBeDisabled();
  await compare.click();

  const comparison = canvas.getByRole("region", { name: "Comparison" });
  await expect(comparison.getByText(`Result 2 against Result 1: Added the exclusion of ${NAMES["paper-3"]}; changed step s1.`)).toBeVisible();
  await expect(comparison.getByText("Result 1 · Random effects (REML) · k = 3 · rev 1 · u1")).toBeVisible();
  await expect(comparison.getByText("Result 2 · Fixed effect · k = 2 · rev 2 · u1")).toBeVisible();
  const plots = comparison.getByRole("group", { name: /forest plot/ });
  await expect(plots).toHaveCount(2);
  // One scale and one row order: the same study sits at the same height within each plot, and the one Result 2 left out keeps its row.
  const [a, b] = [plots.nth(0), plots.nth(1)];
  const at = async (plot: typeof a) => (await plot.getByText(NAMES["paper-2"]).first().boundingBox())!.y - (await plot.boundingBox())!.y;
  expect(await at(a)).toBe(await at(b));
  await expect(b.getByText("left out", { exact: true })).toBeVisible();
  await expect(comparison.getByRole("grid", { name: "Compared figures" }).locator("strong")).toHaveText(["2", "Fixed effect"]);
  await expect(canvas.getByRole("region", { name: "Result", exact: true })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await comparison.getByRole("button", { name: "Close comparison" }).click();
  await expect(canvas.getByRole("region", { name: "Comparison" })).toHaveCount(0);
  await expect(canvas.getByRole("region", { name: "Result", exact: true })).toBeVisible();

  // Unticking one leaves nothing to compare, and ticking it again does not compare until Compare is pressed.
  await compare.click();
  await picks.getByRole("checkbox", { exact: true, name: "Compare Result 2" }).uncheck();
  await expect(canvas.getByRole("region", { name: "Comparison" })).toHaveCount(0);
  await picks.getByRole("checkbox", { exact: true, name: "Compare Result 2" }).check();
  await expect(canvas.getByRole("region", { name: "Comparison" })).toHaveCount(0);
});

test("with the chat folded, three results compare, and unfolding it keeps two", async ({ page }) => {
  const { canvas, picks } = await open(page);
  await page.getByRole("button", { name: "Fold Stats agent" }).click();
  for (const n of [1, 2, 3]) await picks.getByRole("checkbox", { exact: true, name: `Compare Result ${n}` }).check();
  await canvas.getByRole("button", { name: "Compare", exact: true }).click();
  const comparison = canvas.getByRole("region", { name: "Comparison" });
  await expect(comparison.getByRole("group", { name: /forest plot/ })).toHaveCount(3);
  expect(await figuresScroll(comparison)).toEqual([false, false, false]);
  await expect(comparison.getByText(/^Result 3 against Result 1: /)).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.getByRole("button", { name: "Stats agent", exact: true }).click();
  await expect(comparison.getByRole("group", { name: /forest plot/ })).toHaveCount(2);
  await expect(picks.getByRole("checkbox", { checked: true })).toHaveCount(2);
});

test("two plots sit side by side where the comparison is 66rem wide, and no figure scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 2400, height: 900 });
  const { canvas, picks } = await open(page);
  await page.getByRole("button", { name: "Fold Stats agent" }).click();
  for (const n of [1, 2]) await picks.getByRole("checkbox", { exact: true, name: `Compare Result ${n}` }).check();
  await canvas.getByRole("button", { name: "Compare", exact: true }).click();
  const comparison = canvas.getByRole("region", { name: "Comparison" });
  const [one, two] = await Promise.all([0, 1].map((n) => comparison.getByRole("group", { name: /forest plot/ }).nth(n).boundingBox()));
  expect(two!.x).toBeGreaterThanOrEqual(one!.x + one!.width);
  expect(await figuresScroll(comparison)).toEqual([false, false]);
});

test("All results opens a drawer with a row per result, ticked to compare as the tabs are", async ({ page }) => {
  const { canvas } = await open(page);
  await canvas.getByRole("button", { name: "All results (3)" }).click();
  const drawer = page.getByRole("dialog", { name: "All results (3)" });
  const table = drawer.getByRole("grid", { name: "All results" });
  await expect(table.getByRole("row")).toHaveCount(4);
  const row = (name: string) => table.getByRole("row").filter({ has: page.getByRole("rowheader", { name, exact: true }) });
  await expect(row("2")).toContainText(`Added the exclusion of ${NAMES["paper-3"]}; changed step s1.`);
  await expect(row("3")).toContainText("Not poolable");
  expect((await axe(page).analyze()).violations).toEqual([]);

  await expect(row("3").getByRole("checkbox")).toBeEnabled();
  await row("1").getByRole("checkbox").check();
  await row("3").getByRole("checkbox").check();
  await drawer.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  const comparison = canvas.getByRole("region", { name: "Comparison" });
  await expect(comparison.getByText(/^Result 3 against Result 1: /)).toBeVisible();
  await expect(comparison.getByRole("paragraph").filter({ hasText: /^Not poolable$/ })).toBeVisible();
});
