import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { yourDataFixture } from "../src/features/workbench/your-data/fixtures";
import { FILTERS_INFO, QUESTION_INFO } from "../src/features/workbench/your-data/model";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

test.beforeEach(({ page }) =>
  page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })),
);

async function open(page: Page) {
  await serveFake(page, createFake({ fixture: yourDataFixture() }));
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();
  return yourData;
}

test("each part is one line in its group, the arms say what they keep, and the others say nothing of it", async ({ page }) => {
  const yourData = await open(page);
  for (const [group, names] of [
    ["The question", ["Outcome toxicity", "Exposure variant", "Comparator wild type", "Measure Odds ratio"]],
    ["Filters", []],
    ["Reading", ["Counts Not set", "Values Reported", "Tally Not set"]],
  ] as const) {
    const lines = yourData.getByRole("group", { name: group }).locator("button[data-part]");
    await expect(lines).toHaveCount(names.length);
    for (const [i, name] of names.entries()) await expect(lines.nth(i)).toHaveAccessibleName(new RegExp(`^${name}( \\d+ rows? · \\d+ papers?)?$`));
  }
  for (const arm of [/^Exposure variant/, /^Comparator wild type/]) await expect(yourData.getByRole("button", { name: arm })).toContainText(/\d+ rows? · \d+ papers?/);
  for (const other of [/^Outcome toxicity/, /^Measure/, /^Counts/, /^Values/, /^Tally/]) await expect(yourData.getByRole("button", { name: other })).not.toContainText(/papers?/);
});

for (const [group, text] of [
  ["The question", QUESTION_INFO],
  ["Filters", FILTERS_INFO],
] as const) {
  test(`the info button after ${group} opens its text by pointer and by keyboard, and Escape closes it`, async ({ page }) => {
    const yourData = await open(page);
    const parts = yourData.getByRole("group", { name: group });
    const info = parts.getByRole("button", { name: text });
    const tip = page.locator(".mc-tooltip", { hasText: text });
    await expect(tip).toHaveCount(0);
    // A tooltip closes when the page scrolls, and focusing a control past the fold scrolls the page smoothly,
    // so the group sits in view before any focus moves.
    await parts.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));

    // React Aria counts a hover once the pointer has moved on the page.
    await page.mouse.move(1, 1);
    await info.hover();
    await expect(tip).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(tip).toHaveCount(0);

    await parts.locator("ul button").first().focus();
    await page.keyboard.press("Shift+Tab");
    await expect(info).toBeFocused();
    await expect(tip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
  });
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`the list with an editor open has no accessibility violation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const yourData = await open(page);
    if (width < 768) await page.getByRole("button", { name: "Fold Stats agent" }).click();
    await yourData.getByRole("button", { name: /Exposure variant/ }).click();
    await expect(page.getByRole("region", { name: "Edit Exposure" })).toBeVisible();
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
}
