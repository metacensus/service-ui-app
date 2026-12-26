import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { BRANCH_COUNTS_SPEC, BRANCH_FIELDS, BRANCH_OTHER_FIELDS, BRANCH_SPEC, branchFixture } from "../src/features/workbench/your-data/branchFixtures";
import { CLAUSE_FIELDS, OTHER_FIELDS, yourDataFixture } from "../src/features/workbench/your-data/fixtures";
import { UNREAD_REASON, UNREAD_TITLE, plainOf } from "../src/features/workbench/your-data/model";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

test.beforeEach(({ page }) =>
  page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })),
);

const FIXTURES = [
  ["the clause-named fixture", CLAUSE_FIELDS],
  ["the other-named fixture", OTHER_FIELDS],
] as const;

/** The papers `as2` keeps in the fixture: each of its three papers holds a row of the variant's toxicity against the wild type. */
const PAPERS = 3;

/** The saved spec served uncounted, so the Studies line counts the rows its filters keep from the run's rows. */
async function open(page: Page, names: typeof CLAUSE_FIELDS, counts: string[] = []) {
  const fixture = yourDataFixture(names, counts);
  const papers = PAPERS;
  await serveFake(page, createFake({ fixture, uncounted: true }));
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();
  const studies = page.getByRole("region", { name: "Studies" });
  return { yourData, studies, papers, panel: page.getByRole("region", { name: /^Edit / }) };
}

const keptPapers = (text: string | null) => Number(/rows · (\d+) of/.exec(text ?? "")?.[1]);
const kept = (text: string | null) => Number(/Keeps (\d+) of/.exec(text ?? "")?.[1]);
const matching = (text: string | null) => Number(/(\d+) rows? match/.exec(text ?? "")?.[1]);

for (const [name, names] of FIXTURES) {
  test.describe(name, () => {
    test("the total reads the Studies line's rows at rest, moves as a value is ticked, and the Studies line reads the last total once Done saves it", async ({ page }) => {
      const { yourData, studies, papers, panel } = await open(page, names);
      const line = studies.getByText(/rows? match/);
      await expect(line).toBeVisible();
      await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
      const total = panel.getByRole("status");
      await expect(total).toContainText("· whole selection");
      const atRest = kept(await total.textContent());
      expect(atRest).toBe(matching(await line.textContent()));
      expect(keptPapers(await total.textContent())).toBe(papers);

      await panel.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
      await expect.poll(async () => kept(await total.textContent())).not.toBe(atRest);
      expect(matching(await line.textContent())).toBe(atRest);

      const last = kept(await total.textContent());
      await panel.getByRole("button", { name: "Done" }).click();
      await expect(panel).toBeHidden();
      await expect.poll(async () => matching(await line.textContent())).toBe(last);
    });

    test("under counts, the Exposure panel's total reads the Studies line's rows at rest", async ({ page }) => {
      const { yourData, studies, papers, panel } = await open(page, names, ["events", "total"]);
      const line = studies.getByText(/rows? match/);
      await expect(line).toBeVisible();
      await yourData.getByRole("button", { name: /Exposure variant/ }).click();
      const total = panel.getByRole("status");
      await expect.poll(async () => kept(await total.textContent())).toBe(matching(await line.textContent()));
      expect(keptPapers(await total.textContent())).toBe(papers);
    });
  });
}

for (const [name, names] of FIXTURES) {
  test(`${name}: a value with no rows is hidden behind Show 1, listed in place, and kept once ticked; another field starts hidden again`, async ({ page }) => {
    const { yourData, panel } = await open(page, names);
    await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
    const values = panel.getByRole("table", { name: /values$/ });
    const options = values.getByRole("group");
    await expect(options).toHaveCount(2);
    await expect(panel.getByText("Values with no rows are hidden")).toBeVisible();
    const show = panel.getByRole("button", { name: "Show 1 value with no rows" });
    await expect(show).toHaveAttribute("aria-expanded", "false");
    await show.click();
    await expect(panel.getByRole("button", { name: "Hide 1 value with no rows" })).toHaveAttribute("aria-expanded", "true");
    await expect(options).toHaveCount(3);
    await expect(options.nth(2)).toHaveAccessibleName("survival");

    await options.nth(2).getByRole("button", { name: "is", exact: true }).click();
    await expect(panel.getByRole("button", { name: /value with no rows$/ })).toHaveCount(0);
    await expect(options).toHaveCount(3);

    await panel.getByRole("button", { name: /^region/ }).click();
    await panel.getByRole("button", { name: new RegExp(`^${plainOf(names.outcome)}`) }).click();
    await expect(panel.getByRole("button", { name: "Show 1 value with no rows" })).toHaveAttribute("aria-expanded", "false");
  });
}

test("a value that keeps no rows under the rest of the selection is greyed and last, and can still be set", async ({ page }) => {
  const { yourData, panel } = await open(page, CLAUSE_FIELDS);
  await yourData.getByRole("button", { name: /Exposure variant/ }).click();
  const rows = panel.getByRole("table", { name: "exposure values" }).getByRole("row").filter({ has: page.getByRole("group") });
  await expect(rows).toHaveText([/^variant.*43$/, /^other.*keeps no rows.*00$/]);
  await expect(rows.nth(1)).toHaveAttribute("data-empty", "");
  await rows.nth(1).getByRole("button", { name: "is", exact: true }).click();
  await expect(rows.nth(1).getByRole("button", { name: "is", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("list", { name: "Chosen values" })).toContainText("is other");
});

test("a search lists the value with no rows that it matches, with nothing to show", async ({ page }) => {
  const { yourData, panel } = await open(page, CLAUSE_FIELDS);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await panel.getByRole("searchbox", { name: "Field or value" }).fill("surv");
  await expect(panel.getByRole("group", { name: "survival", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: /value with no rows$/ })).toHaveCount(0);
});

test("the panel has no accessibility violation with the hidden values shown, at desktop width and at 390px", async ({ page }) => {
  const { yourData, panel } = await open(page, CLAUSE_FIELDS);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await panel.getByRole("button", { name: "Show 1 value with no rows" }).click();
  await expect(panel.getByRole("group", { name: "survival", exact: true })).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Fold Stats agent" }).click();
  await expect(panel.getByRole("group", { name: "survival", exact: true })).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

const BRANCHES = [
  ["the role-named branch fixture", BRANCH_FIELDS],
  ["the other-named branch fixture", BRANCH_OTHER_FIELDS],
] as const;

/** The unread filter sits on the region, beside the arm rows the specs' studies name. The fixture's three papers each hold one
 *  arm row of each side, so the Studies line and the panel's total both keep none of its 6 arm rows. */
async function openBranch(page: Page, names: typeof BRANCH_FIELDS, spec: string) {
  await serveFake(page, createFake({ fixture: branchFixture(names), uncounted: true }));
  await page.goto(`/topics/t1/topic-workbench/${spec}`);
  const yourData = page.getByRole("region", { name: "Your data" });
  const region = yourData.getByRole("button", { name: new RegExp(`^${plainOf(names.region)} EU`) });
  await expect(region).toBeVisible();
  return { yourData, region, studies: page.getByRole("region", { name: "Studies" }), panel: page.getByRole("region", { name: /^Edit / }) };
}

for (const [name, names] of BRANCHES) {
  for (const spec of [BRANCH_COUNTS_SPEC, BRANCH_SPEC]) {
    test.describe(`${name}, ${spec}`, () => {
      test("the saved unread filter's chip says so, and its panel gives the reason and lists the field as text", async ({ page }) => {
        const { yourData, region, panel } = await openBranch(page, names, spec);
        await expect(yourData.getByText("Can't be read with this question")).toHaveCount(1);
        await region.click();
        await expect(panel.getByRole("heading", { name: UNREAD_TITLE })).toBeVisible();
        await expect(panel.getByText(UNREAD_REASON)).toBeVisible();
        await expect(panel.getByText(/The analysis can't read this field with this question/)).toBeVisible();
        await expect(panel.getByRole("button", { name: new RegExp(`^${plainOf(names.region)}`) })).toHaveCount(0);
        await expect(panel.getByRole("table")).toHaveCount(0);

        await panel.getByRole("listitem").filter({ hasText: plainOf(names.region) }).click();
        await expect(panel.getByText(/The analysis can't read this field with this question/)).toBeVisible();
        await expect(panel.getByRole("table")).toHaveCount(0);

        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();
        await expect(region).toBeVisible();
        await expect(yourData.getByText("Can't be read with this question")).toHaveCount(1);
      });

      test("the Studies list reads no study as Can't tell, and its line agrees with the panel's total", async ({ page }) => {
        const { region, studies, panel } = await openBranch(page, names, spec);
        await expect(studies.getByText("Can't tell")).toHaveCount(0);
        await expect(studies.getByText(/No row matches these filters/)).toBeVisible();
        await region.click();
        await expect(panel.getByRole("status")).toContainText("Keeps 0 of 6 rows");
        await expect(studies.getByText("Can't tell")).toHaveCount(0);
      });

      test("the panel on the unread filter has no accessibility violation, at desktop width and at 390px", async ({ page }) => {
        const { region, panel } = await openBranch(page, names, spec);
        await region.click();
        await expect(panel.getByText(UNREAD_REASON)).toBeVisible();
        await settled(page);
        expect((await axe(page).analyze()).violations).toEqual([]);

        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole("button", { name: "Fold Stats agent" }).click();
        await expect(panel.getByText(UNREAD_REASON)).toBeVisible();
        await settled(page);
        expect((await axe(page).analyze()).violations).toEqual([]);
      });
    });
  }
}
