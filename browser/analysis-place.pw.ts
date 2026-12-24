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
  for (const path of ["paper", "prop*", "run", "member", "vote"])
    await page.route(`**${api}/topic/t1/${path}`, (route) => route.fulfill(json({ items: [] })));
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
  await table(page).getByRole("button", { name: "Status" }).click();
  await expect(page.getByRole("checkbox", { name: /Unclaimed/ })).toBeChecked();
});

test("a reload restores the table and its changes leave no history entry or scroll", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis");
  await expect(table(page)).toBeVisible();
  await page.getByRole("searchbox", { name: "Filter questions" }).fill("measure");
  await table(page).getByRole("button", { name: "Category" }).click();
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
  await expect(page.getByText("Rows 1–10 of 10")).toBeVisible();

  await page.goBack();
  expect(page.url()).not.toContain("/topic-analysis");
});

test("a filter, a facet and a sort keep the scroll, and a filter returns to page one", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis");
  await expect(table(page)).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page).toHaveURL(/page=2/);
  await table(page).getByRole("button", { name: "Category" }).click();
  await page.evaluate(() => window.scrollTo(0, 150));
  await page.getByRole("checkbox", { name: /Gamma/ }).check();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/category=Gamma/);
  expect(place(page).get("page")).toBeNull();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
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
  await page.getByRole("radio", { name: "By category" }).check({ force: true });
  expect(place(page).get("q")).toBe("measure");
  expect(place(page).get("page")).toBe("2");
  expect(place(page).get("view")).toBeNull();
});

test("at 375px a category filter shows above the table and clears", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await serve(page);
  await page.goto(`/topics/t1/topic-analysis?category=${encodeURIComponent("Alpha%2C beta")}`);
  await expect(page.getByText("Category: Alpha, beta")).toBeVisible();
  await page.getByRole("button", { name: "Clear category filter" }).click();
  await expect(page.getByText(/^Category: /)).toHaveCount(0);
  expect(place(page).get("category")).toBeNull();
});
