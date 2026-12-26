import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { dataOf, selectionKeeps } from "../src/features/workbench/your-data/model";
import { CLAUSE_FIELDS, OTHER_FIELDS, yourDataFixture } from "../src/features/workbench/your-data/fixtures";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

test.beforeEach(({ page }) =>
  page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })),
);

const FIXTURES = [
  ["the clause-named fixture", CLAUSE_FIELDS],
  ["the other-named fixture", OTHER_FIELDS],
] as const;

/** The saved spec served uncounted, so the Studies line counts the rows its filters keep from the run's rows. */
async function open(page: Page, names: typeof CLAUSE_FIELDS, counts: string[] = []) {
  const fixture = yourDataFixture(names, counts);
  const data = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
  const papers = selectionKeeps(data, fixture.specs.filter((s) => s.id === "as2").at(-1)!.selection).papers.length;
  await serveFake(page, createFake({ fixture, uncounted: true }));
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();
  const studies = page.getByRole("region", { name: "Studies" });
  return { yourData, studies, papers, panel: page.getByRole("dialog") };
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

      await panel.getByRole("checkbox", { name: "response" }).check();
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

test("a value with no rows is hidden behind Show 1, listed in place, and kept once ticked; another field starts hidden again", async ({ page }) => {
  const { yourData, panel } = await open(page, CLAUSE_FIELDS);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  const values = panel.getByRole("table", { name: /values$/ });
  const options = values.getByRole("checkbox");
  await expect(options).toHaveCount(2);
  await expect(panel.getByText("Values with no rows are hidden")).toBeVisible();
  const show = panel.getByRole("button", { name: "Show 1 value with no rows" });
  await expect(show).toHaveAttribute("aria-expanded", "false");
  await show.click();
  await expect(panel.getByRole("button", { name: "Hide 1 value with no rows" })).toHaveAttribute("aria-expanded", "true");
  await expect(options).toHaveCount(3);
  await expect(options.nth(2)).toHaveAccessibleName("survival");

  await options.nth(2).check();
  await expect(panel.getByRole("button", { name: /value with no rows$/ })).toHaveCount(0);
  await expect(options).toHaveCount(3);

  await panel.getByRole("button", { name: /^region/ }).click();
  await panel.getByRole("button", { name: /^outcome/ }).click();
  await expect(panel.getByRole("button", { name: "Show 1 value with no rows" })).toHaveAttribute("aria-expanded", "false");
});

test("a search lists the value with no rows that it matches, with nothing to show", async ({ page }) => {
  const { yourData, panel } = await open(page, CLAUSE_FIELDS);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await panel.getByRole("searchbox", { name: "Field or value" }).fill("surv");
  await expect(panel.getByRole("checkbox", { name: "survival" })).toBeVisible();
  await expect(panel.getByRole("button", { name: /value with no rows$/ })).toHaveCount(0);
});

test("the panel has no accessibility violation with the hidden values shown, at desktop width and at 390px", async ({ page }) => {
  const { yourData, panel } = await open(page, CLAUSE_FIELDS);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await panel.getByRole("button", { name: "Show 1 value with no rows" }).click();
  await expect(panel.getByRole("checkbox", { name: "survival" })).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel.getByRole("checkbox", { name: "survival" })).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
