import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { UNLISTED_SPECS, unlistedFixture } from "../src/features/workbench/your-data/unlistedFixtures";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

test.beforeEach(({ page }) =>
  page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })),
);

/** The open editor, which a part's line and + Add filter open beside the list. */
const editor = (page: Page) => page.getByRole("region", { name: /^(Edit .+|Add filter)$/ });

async function open(page: Page, spec: string, clause: RegExp) {
  const fake = createFake({ fixture: unlistedFixture() });
  await serveFake(page, fake);
  await page.goto(`/topics/t1/topic-workbench/${spec}`);
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: clause })).toBeVisible();
  const saved = () => fake.state().specs.filter((s) => s.id === spec).at(-1)!;
  return { yourData, saved };
}

test("a clause's panel and + Add filter's list the current entries only, and say how many rows hold others", async ({ page }) => {
  const { yourData } = await open(page, "as2", /^Outcome toxicity/);
  await expect(yourData.getByRole("note")).toHaveCount(0);
  await yourData.getByRole("button", { name: /^Outcome toxicity/ }).click();
  const outcome = page.getByRole("table", { name: "outcome values" });
  await expect(outcome.getByRole("row").filter({ has: page.getByRole("group") })).toHaveText([/^toxicity.*43$/, /^response.*22$/]);
  await expect(page.getByText("2 rows hold a value that can't be picked: it was retired from the list.")).toBeVisible();
  await outcome.getByRole("group", { name: "toxicity", exact: true }).getByRole("button", { name: "is", exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(editor(page)).toBeHidden();

  await yourData.getByRole("button", { name: "Add filter" }).click();
  const panel = editor(page);
  await panel.getByRole("button", { name: /^setting/ }).click();
  await expect(panel.getByRole("table", { name: "setting values" }).getByRole("row").filter({ has: page.getByRole("group") })).toHaveText([/^inpatient.*32$/, /^outpatient.*11$/]);
  await expect(panel).toContainText("2 rows hold values that can't be picked: some were retired from the list, and some were never in it.");
});

test("a saved analysis holding a retired id names it and its replacement, and ticking the replacement saves only current values", async ({ page }) => {
  const { yourData, saved } = await open(page, UNLISTED_SPECS.tox, /^Outcome tox/);
  const alert = yourData.getByRole("note");
  await expect(alert).toHaveText("Outcome holds a value, which its list doesn't offer. No change to this analysis saves until it is replaced: open it and choose another value.");
  const before = saved().revision;
  await yourData.getByRole("button", { name: /^Outcome tox/ }).click();
  const values = page.getByRole("table", { name: "outcome values" });
  await expect(values.getByRole("row", { name: /tox · not in the list/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Chosen values" }).getByRole("button", { name: "Remove is tox" })).toBeVisible();
  await expect(values.getByRole("group", { name: "tox", exact: true })).toHaveCount(0);
  await expect(page.getByText("A value was retired from the list (Duplicate of another entry), and “toxicity” replaces it.")).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await values.getByRole("group", { name: "toxicity", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await editor(page).getByRole("button", { name: "Done" }).click();
  await expect(alert).toHaveCount(0);
  expect(saved().revision).toBe(before + 1);
  expect(saved().selection?.outcome?.values).toEqual(["toxicity"]);
});

test("a filter whose only value was never listed is replaced by ticking a current one", async ({ page }) => {
  const { yourData, saved } = await open(page, UNLISTED_SPECS.home, /^setting Unknown term/);
  await expect(yourData.getByRole("note")).toContainText("Setting holds a value");
  await yourData.getByRole("button", { name: /^setting Unknown term/ }).click();
  const values = page.getByRole("table", { name: "setting values" });
  await expect(values.getByRole("group", { name: "home", exact: true })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Chosen values" }).getByRole("button", { name: "Remove is home" })).toBeVisible();
  await expect(page.getByText("A value was never in the list.")).toBeVisible();
  await values.getByRole("group", { name: "inpatient", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await editor(page).getByRole("button", { name: "Done" }).click();
  await expect(yourData.getByRole("note")).toHaveCount(0);
  expect(saved().selection?.filters.map((f) => [f.field, f.values])).toEqual([["setting", ["inpatient"]]]);
});
