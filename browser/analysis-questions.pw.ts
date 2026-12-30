import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { methodology } from "../src/features/analysis/model/fixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, tolerated: [`${api}/topic/t1/question/q29/hold`] });

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

const categories = ["Alpha", "Beta", "Gamma", "Delta"];
const unbroken = `Is ${"x".repeat(300)} stated?`;

type Held = { userId: string; held: boolean };
const questions = () =>
  Array.from({ length: 30 }, (_, i) => ({
    id: `q${i + 1}`,
    topicId: "t1",
    methodologyId: "m1",
    text: i === 0 ? unbroken : `Is measure ${i + 1} stated?`,
    category: categories[i % categories.length]!,
    paperIds: i % 3 === 0 ? [] : ["p1", "p2"],
    holders: [] as Held[],
  }));

/** The topic's questions, held in memory so a hold changes what the next read returns; q29 refuses its hold. */
async function serve(page: Page) {
  const list = questions();
  for (const path of ["paper", "prop*", "run", "member", "vote"])
    await page.route(`**${api}/topic/t1/${path}`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/question/*/answer*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded: "2026-01-01T00:00:00Z", content: { name: "Test User", email: "test@example.com", country: "US" } }))
  );
  await page.route(`**${api}/methodology/*`, (route) => route.fulfill(json(methodology)));
  await page.route(`**${api}/topic/t1/question`, (route) => route.fulfill(json({ items: list })));
  await page.route(`**${api}/topic/t1/question/*/hold`, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2)!;
    if (id === "q29") return route.fulfill(json({ error: "unavailable" }, 500));
    list.find((q) => q.id === id)!.holders.push({ userId: "u1", held: true });
    return route.fulfill(json({}));
  });
}

for (const width of [375, 1280])
  test(`at ${width}px the question table stays inside the page`, async ({ page }) => {
    // Axe scans each state in both colour schemes, which takes seconds on the cluster runner.
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    // Inter is held back, so the table first renders in the platform's fallback font, as it does while Inter loads.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/*.woff2", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/topics/t1/topic-analysis");
    const table = page.getByRole("grid", { name: "Questions" });
    await expect(table).toBeVisible();
    // The signed-in member's Claim buttons are the last thing the table gains.
    await expect(table.getByRole("button", { name: /^Claim:/ }).first()).toBeVisible();
    // What overflows, by selector, so a failure reads as what it is.
    const overflowing = () =>
      page.evaluate(() => {
        const wide = (el: Element) => el.scrollWidth > el.clientWidth;
        const name = (el: Element) => `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(" ").join(".")}` : ""}`;
        const roots = [document.documentElement, ...document.querySelectorAll(".mc-data-table-scroll")];
        return roots.filter(wide).map((el) => `${name(el)} ${el.scrollWidth}>${el.clientWidth}`);
      });
    expect(await page.evaluate(() => document.fonts.status)).toBe("loading");
    expect(await overflowing()).toEqual([]);
    release();
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
    expect(await overflowing()).toEqual([]);

    const headers = table.getByRole("columnheader");
    if (width === 375) {
      for (const hidden of ["Category", "References", "Held by"]) await expect(headers.filter({ hasText: hidden })).toHaveCount(0);
      const first = table.getByRole("row").nth(1);
      await expect(first.getByRole("link")).toBeVisible();
      await expect(first.getByRole("button", { name: /^Claim:/ })).toBeVisible();
      await first.getByRole("button", { name: /^Papers and holders:/ }).click();
      await expect(page.getByText("0 references")).toBeVisible();
      await expect(page.getByText("No papers yet.")).toBeVisible();
      await expect(page.getByText("No one holds it.")).toBeVisible();
    } else {
      for (const shown of ["Category", "References", "Held by"]) await expect(headers.filter({ hasText: shown })).toHaveCount(1);
    }
    expect(await overflowing()).toEqual([]);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

test("Claim all shown claims every page of the unclaimed questions and names the one it could not", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis");
  const table = page.getByRole("grid", { name: "Questions" });
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("checkbox", { name: /Unclaimed/ }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByText("1–25", { exact: true })).toBeVisible();
  await expect(table.getByRole("row").filter({ hasText: "stated?" })).toHaveCount(25);

  const all = page.getByRole("button", { name: "Claim 30 questions that match, across all pages" });
  await all.click();
  await expect(page.getByRole("status").filter({ hasText: "1 question could not be claimed" })).toBeVisible();

  // Every other question is held now, so the Unclaimed filter leaves the refused one alone.
  const failed = table.getByRole("row").filter({ hasText: "Is measure 29 stated?" });
  await expect(failed).toContainText("We couldn't save that. Try again.");
  await expect(table.getByRole("row").filter({ hasText: "stated?" })).toHaveCount(1);

  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("checkbox", { name: /Unclaimed/ }).uncheck();
  await page.keyboard.press("Escape");
  await expect(table.getByRole("button", { name: /^Leave:/ })).toHaveCount(25);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(failed).toContainText("We couldn't save that. Try again.");
  await expect(table.getByRole("button", { name: /^Leave:/ })).toHaveCount(4);
  await expect(table.getByRole("alert")).toHaveCount(0);
  await expect(failed.getByRole("button", { name: /^Claim:/ })).toHaveAccessibleDescription("We couldn't save that. Try again.");
});

test("a facet chosen on a later page holds, and the table returns to its first page", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-analysis");
  const table = page.getByRole("grid", { name: "Questions" });
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("26–30", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/[?&]page=/);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("checkbox", { name: /Alpha/ }).check();
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/[?&]page=/);
  await expect(table.getByRole("row").filter({ hasText: "stated?" })).toHaveCount(8);
  await expect(page.getByRole("button", { name: "Claim 8 questions that match" })).toBeVisible();
});
