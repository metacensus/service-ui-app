import type { Page } from "@playwright/test";
import { createFake, type FakeOptions } from "../src/features/workbench/fake/fake";
import { namesOf, servePapers } from "../src/features/workbench/fake/papers";
import { serveFake } from "../src/features/workbench/fake/serve";
import { yourDataFixture } from "../src/features/workbench/your-data/fixtures";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

/** The titles of the fixture's papers: three hold rows at the schema version the spec reads, and `paper-0` holds none. */
const TITLES = { "paper-0": "Lemon orchard survey", "paper-1": "Apple harvest trial", "paper-2": "Banana grove cohort", "paper-3": "Cherry blossom report" };
const NAMES = namesOf(TITLES);

async function open(page: Page, options: FakeOptions = {}) {
  await servePapers(page, Object.entries(TITLES).map(([id, title]) => ({ id, title })));
  const fake = createFake({ fixture: yourDataFixture(), ...options });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();
  return { fake, yourData, papers: yourData.getByRole("button", { name: /^Papers/ }), panel: page.getByRole("region", { name: /^(Edit .+|Add filter)$/ }) };
}

/** Ticks `value` of `field` in the open Add filter editor. */
async function tick(page: Page, field: string, value: string) {
  const panel = page.getByRole("region", { name: "Add filter" });
  await panel.getByRole("button", { name: new RegExp(`^${field}`) }).click();
  await panel.getByRole("table", { name: `${field} values` }).getByRole("group", { name: value, exact: true }).getByRole("button", { name: "is", exact: true }).click();
}

test("the line reads how many papers the selection keeps, and opens a list naming each, with why one is left out", async ({ page }) => {
  const { papers, yourData } = await open(page);
  await expect(papers).toHaveText("Papers · 3 of 4 kept");
  await expect(papers).toHaveAttribute("aria-expanded", "false");
  await papers.click();
  await expect(papers).toHaveAttribute("aria-expanded", "true");
  const list = yourData.locator(`#${await papers.getAttribute("aria-controls")}`);
  await expect(list.getByRole("listitem")).toHaveText([NAMES["paper-1"], NAMES["paper-2"], NAMES["paper-3"], `${NAMES["paper-0"]}It has no rows at this schema version.`]);
});

test("ticking a value in the editor changes the list at once, with no spec saved and one more preview read; Done reads none", async ({ page }) => {
  const { fake, yourData, papers } = await open(page);
  await papers.click();
  const specs = fake.state().specs.length;
  const previews = fake.state().previews.length;
  await yourData.getByRole("button", { name: "Add filter" }).click();
  await tick(page, "setting", "outpatient");
  await expect(papers).toHaveText("Papers · 1 of 4 kept");
  await expect(yourData.getByRole("listitem").filter({ hasText: NAMES["paper-1"] })).toContainText("No row passes setting.");
  expect(fake.state().specs).toHaveLength(specs);
  expect(fake.state().previews).toHaveLength(previews + 1);

  await page.getByRole("region", { name: "Add filter" }).getByRole("button", { name: "Done" }).click();
  await expect(yourData.getByRole("button", { name: /setting outpatient/ })).toBeVisible();
  expect(fake.state().specs).toHaveLength(specs + 1);
  await expect(papers).toHaveText("Papers · 1 of 4 kept");
  expect(fake.state().previews).toHaveLength(previews + 1);
});

test.describe("where the preview is not served", () => {
  test.use({ tolerated: ["/paper-filter-preview"] });

  test("the line reads unavailable, and the parts list and its editor still work", async ({ page }) => {
    const { yourData, papers, panel } = await open(page, { unpreviewed: true });
    await expect(papers).toHaveText("Papers · unavailable");
    await expect(yourData.getByText("The papers could not be read just now.")).toBeVisible();
    await yourData.getByRole("button", { name: /Exposure variant/ }).click();
    await expect(panel).toBeVisible();
    await expect(yourData.getByRole("button", { name: /Exposure variant \d+ rows? · \d+ papers?/ })).toBeVisible();
  });
});

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`the open list has no accessibility violation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { papers } = await open(page);
    if (width < 768) await page.getByRole("button", { name: "Fold Stats agent" }).click();
    await papers.click();
    await expect(papers).toHaveAttribute("aria-expanded", "true");
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
}
