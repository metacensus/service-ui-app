import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { methodology } from "../src/features/analysis/model/fixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

const categories = ["Alpha, beta", "Gamma", "Delta"];
const questions = Array.from({ length: 30 }, (_, i) => ({
  id: `q${i + 1}`,
  topicId: "t1",
  methodologyId: "m1",
  text: `Is measure ${i + 1} stated?`,
  category: categories[i % categories.length]!,
  paperIds: i % 3 === 0 ? [] : ["p1", "p2"],
  // Every fifth question is held by someone else; the rest are unclaimed.
  holders: i % 5 === 0 ? [{ userId: "u2", held: true }] : [],
}));

async function serve(page: Page) {
  // The question's own page reads more of the topic; this spec leaves it empty.
  await page.route(`**${api}/topic/t1/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/methodology/*`, (route) => route.fulfill(json(methodology)));
  await page.route(`**${api}/topic/t1/question`, (route) => route.fulfill(json({ items: questions })));
}

const place = (page: Page) => new URL(page.url()).searchParams;
const table = (page: Page) => page.getByRole("grid", { name: "Questions" });

test("?state=unclaimed shows the unclaimed questions of every category", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis?state=unclaimed");
  await expect(table(page).getByRole("row").filter({ hasText: "Is measure 1 stated?" })).toHaveCount(0);
  await expect(table(page).getByRole("row").filter({ hasText: "Is measure 2 stated?" })).toHaveCount(1);
  await expect(table(page).getByRole("row").filter({ hasText: "Is measure 3 stated?" })).toHaveCount(1);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(page.getByRole("checkbox", { name: /Unclaimed/ })).toBeChecked();
});

test("a reload restores the table, and its changes add no history entry", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis");
  await expect(table(page)).toBeVisible();
  await page.getByRole("searchbox", { name: "Filter questions" }).fill("measure");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("checkbox", { name: /Alpha, beta/ }).check();
  await page.keyboard.press("Escape");
  await table(page).getByRole("columnheader", { name: "References" }).click();
  await expect(page).toHaveURL(/sort=papers%3Aasc/);
  await table(page).getByRole("button", { name: /^Papers and holders:/ }).first().click();
  const address = page.url();
  expect(place(page).get("category")).toBe("Alpha%2C beta");
  expect(place(page).get("open")).not.toBeNull();

  await page.reload();
  await expect(table(page)).toBeVisible();
  expect(page.url()).toBe(address);
  await expect(page.getByRole("searchbox", { name: "Filter questions" })).toHaveValue("measure");
  await expect(table(page).getByRole("row").filter({ hasText: "stated?" })).toHaveCount(10);
  await expect(page.locator("body")).toMatchAriaSnapshot("- status: 10 of 30 rows");

  // Every change replaced its entry, so Back leaves the page.
  await page.goBack();
  expect(page.url()).not.toContain("/topic-analysis");
});

test("a sort keeps the scroll", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis");
  await expect(table(page).getByRole("link", { name: "Is measure 25 stated?" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight > 150 + innerHeight)).toBe(true);
  // Inter's swap reflows the text above, and the browser's scroll anchoring moves the scroll with it.
  await page.evaluate(() => document.fonts.ready);
  // Clicked from the page itself, since a Playwright click scrolls its target into view.
  await table(page).getByRole("columnheader", { name: "References" }).evaluate((header: HTMLElement) => {
    window.scrollTo({ top: 150, behavior: "instant" });
    header.click();
  });
  await expect(page).toHaveURL(/sort=papers%3Aasc/);
  expect(await page.evaluate(() => window.scrollY)).toBe(150);
});

test("a filter returns to page one", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis?page=2");
  await expect(table(page).getByRole("link", { name: "Is measure 30 stated?" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Filter questions" }).fill("measure");
  await expect(page).toHaveURL(/q=measure/);
  expect(place(page).get("page")).toBeNull();
});

test("opening a question moves and focuses nothing before it opens", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { scrolled: string[] }).scrolled = calls;
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, ...args) {
      calls.push(this.textContent ?? "");
      return original.apply(this, args);
    };
  });
  await serve(page);
  await page.goto("/topics/t1/topic-analysis");
  await table(page).getByRole("link", { name: "Is measure 2 stated?" }).click();
  await expect(page).toHaveURL(/questions\/q2/);
  expect(await page.evaluate(() => (window as unknown as { scrolled: string[] }).scrolled)).toEqual([]);
});

for (const width of [1280, 375])
  test(`at ${width}px Back returns to the question last opened`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await serve(page);
    await page.goto("/topics/t1/topic-analysis");
    await expect(table(page)).toBeVisible();
    await page.getByRole("button", { name: "Next page" }).click();
    const link = table(page).getByRole("link", { name: "Is measure 30 stated?" });
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(page).toHaveURL(/questions\/q30/);

    await page.goBack();
    expect(place(page).get("at")).toBe("q30");
    expect(place(page).get("page")).toBe("2");
    const back = table(page).getByRole("link", { name: "Is measure 30 stated?" });
    await expect(back).toHaveAttribute("aria-current", "location");
    await expect(back).toBeInViewport();
    await expect(back).toBeFocused();
    await expect(table(page).getByText("Last opened")).toHaveCount(1);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

test("By status marks the question last opened, and switching back restores the table", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis?q=measure&page=2");
  await page.getByRole("radio", { name: "By status" }).check({ force: true });
  await expect(page).toHaveURL(/view=status/);
  const card = page.getByRole("region", { name: "Unclaimed" }).getByRole("link", { name: "Is measure 2 stated?" });
  await card.click();
  await page.goBack();
  const back = page.getByRole("region", { name: "Unclaimed" }).getByRole("link", { name: "Is measure 2 stated?" });
  await expect(back).toHaveAttribute("aria-current", "location");
  await expect(back).toBeInViewport();
  await expect(back).toBeFocused();
  // The page returns to the question at once, as Back restores a page, so nothing moves under the next click.
  const scrolled = await page.evaluate(async () => {
    const before = window.scrollY;
    await new Promise(requestAnimationFrame);
    return window.scrollY - before;
  });
  expect(scrolled).toBe(0);
  await page.getByRole("radio", { name: "By category" }).check({ force: true });
  expect(place(page).get("q")).toBe("measure");
  expect(place(page).get("page")).toBe("2");
  expect(place(page).get("view")).toBeNull();
});

test("at 375px a category filter shows above the table and clears", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await serve(page);
  await page.goto(`/topics/t1/topic-analysis?category=${encodeURIComponent("Alpha%2C beta")}`);
  // The table's chip for a filter it holds, drawn while the width hides the Category column.
  const active = page.getByRole("group", { name: "Filtering by" });
  await expect(page.getByRole("columnheader", { name: /Category/ })).toHaveCount(0);
  await expect(active.getByText("Category: Alpha, beta", { exact: true })).toBeVisible();
  await active.getByRole("button", { name: "Remove Category: Alpha, beta", exact: true }).click();
  await expect(active).toHaveCount(0);
  expect(place(page).get("category")).toBeNull();
});
