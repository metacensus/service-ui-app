import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { papersOf } from "../src/features/workbench/fake/papers";
import { serveFake } from "../src/features/workbench/fake/serve";
import { NAMES, SPEC, TITLES, studiesFixture, uncountedFixture } from "../src/features/workbench/studies/fixtures";
import { COUNT_NAMES, COUNT_TITLES, SPEC as COUNTS, armKey, derivedCountsFixture } from "../src/features/workbench/your-data/derivedFixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 }, tolerated: [`${api}/topic/t1/analysis-spec/${SPEC}/confirmation`, `${api}/topic/t1/run/run-gone/result`] });

async function open(page: Page, { fixture = studiesFixture(), uncounted = false } = {}) {
  const fake = createFake({ fixture, uncounted });
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papersOf(TITLES) }) }),
  );
  await serveFake(page, fake);
  await page.goto(`/topics/t1/topic-workbench/${SPEC}`);
  await expect(page.getByRole("heading", { name: "Studies and data", level: 2 })).toBeVisible();
  return { fake, studies: page.getByRole("region", { name: "Studies" }) };
}

test("the list counts what the revision keeps and draws a row per study, flagging the agent's choices", async ({ page }) => {
  const { studies } = await open(page);

  await expect(studies.getByText("3 studies", { exact: true })).toBeVisible();
  await expect(studies.getByText("Can be pooled")).toBeVisible();
  await expect(studies.getByText("Not confirmed", { exact: true })).toBeVisible();
  const table = studies.getByRole("grid", { name: "Studies" });
  await expect(table.getByRole("row")).toHaveCount(6);
  await expect(table.getByText("95% CI", { exact: false })).toHaveCount(0);
  await expect(table.getByText("Reports the same patients as the second study.")).toBeVisible();
  await expect(studies.getByRole("img", { name: "Agent's choice" })).toHaveCount(2);
  await expect(studies.getByText("The larger of the paper's two rows.")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a row expands in place to its candidate rows, the values as printed and the quote they rest on", async ({ page }) => {
  const { studies } = await open(page);

  await studies.getByRole("button", { name: `Expand ${NAMES.p1}` }).click();
  const band = studies.getByRole("region", { name: `Data drawn from ${NAMES.p1}` });
  await expect(band.getByText("Not used: Another row stands for its study")).toBeVisible();
  await expect(band.getByText("Printed in the paper").first()).toBeVisible();
  await expect(band.getByText("The odds ratio was 1.8", { exact: false })).toBeVisible();
  const table = (await studies.getByRole("grid", { name: "Studies" }).boundingBox())!;
  expect((await band.boundingBox())!.width).toBeGreaterThan(table.width - 60);

  await studies.getByRole("button", { name: `Collapse ${NAMES.p1}` }).click();
  await expect(band).toHaveCount(0);
});

test("Leave out writes an exclusion as a new revision, and Put back removes it", async ({ page }) => {
  const { fake, studies } = await open(page);

  await studies.getByRole("button", { name: `Leave out ${NAMES.p5}` }).click();
  await expect(studies.getByRole("button", { name: `Put back ${NAMES.p5}` })).toBeVisible();
  expect(fake.state().specs.filter((s) => s.id === SPEC).at(-1)?.comparability?.exclusions.map((e) => e.paperId)).toEqual(["p3", "p5"]);

  await studies.getByRole("button", { name: `Put back ${NAMES.p5}` }).click();
  await expect(studies.getByRole("button", { name: `Leave out ${NAMES.p5}` })).toBeVisible();
  expect(fake.state().specs.filter((s) => s.id === SPEC).at(-1)?.comparability?.exclusions.map((e) => e.paperId)).toEqual(["p3"]);
});

test("confirming folds the list to one line of names that reopens it", async ({ page }) => {
  const { studies } = await open(page);

  await expect(studies.getByText("You agree these rows stand for each study. 4 agent choices inside.")).toBeVisible();
  await studies.getByRole("button", { name: "Confirm 3 studies as inputs" }).click();

  await expect(studies.getByText("confirmed · rev 1")).toBeVisible();
  await expect(studies.getByRole("grid", { name: "Studies" })).toHaveCount(0);
  await expect(studies.getByText(`${NAMES.p1}, ${NAMES.p2}, ${NAMES.p5}`)).toBeVisible();

  await studies.getByRole("button", { name: "Show studies" }).click();
  await expect(studies.getByRole("grid", { name: "Studies" })).toBeVisible();
  await expect(studies.getByText("confirmed · rev 1")).toBeVisible();
});

test("confirming a revision another write has passed rereads and says so", async ({ page }) => {
  const { fake, studies } = await open(page);

  const latest = fake.state().specs.at(-1)!;
  fake.handle("POST", `${api}/topic/t1/analysis-spec/${SPEC}`, { ...latest, expectedRevision: 1 });
  await studies.getByRole("button", { name: "Confirm 3 studies as inputs" }).click();

  await expect(studies.getByText("This exploration has a newer revision, shown now.", { exact: false })).toBeVisible();
  await expect(studies.getByText("Not confirmed", { exact: true })).toBeVisible();
  await expect(studies.getByRole("button", { name: "Confirm 3 studies as inputs" })).toBeEnabled();
});

test.describe("a revision the server serves uncounted", () => {
  const KEPT = "4 rows match these filters.";

  test("counts the rows its filters keep and lists the studies the spec names", async ({ page }) => {
    const { studies } = await open(page, { fixture: uncountedFixture(), uncounted: true });
    await expect(studies.getByText(KEPT)).toBeVisible();
    await expect(studies.getByText(/stud(y|ies) found/)).toHaveCount(0);
    const table = studies.getByRole("grid", { name: "Studies" });
    await expect(table.getByRole("row")).toHaveCount(5);
    await expect(table.getByText("In the spec", { exact: true })).toHaveCount(3);
    await expect(table.getByText("Left out", { exact: true })).toHaveCount(1);
    await expect(table.getByText("Used", { exact: true })).toHaveCount(0);
    await expect(table.getByText(NAMES.p5)).toBeVisible();
    await expect(table.getByText("95% CI", { exact: false })).toHaveCount(0);
    await expect(studies.getByRole("button", { name: `Put back ${NAMES.p3}` })).toBeVisible();
    await expect(studies.getByRole("button", { name: `Leave out ${NAMES.p1}` })).toBeVisible();
  });

  test("Leave out writes an exclusion and Put back removes one already written", async ({ page }) => {
    const { fake, studies } = await open(page, { fixture: uncountedFixture(), uncounted: true });
    const excluded = () => fake.state().specs.filter((s) => s.id === SPEC).at(-1)?.comparability?.exclusions.map((e) => e.paperId);

    await studies.getByRole("button", { name: `Put back ${NAMES.p3}` }).click();
    await expect(studies.getByRole("button", { name: `Leave out ${NAMES.p3}` })).toBeVisible();
    expect(excluded()).toEqual([]);

    await studies.getByRole("button", { name: `Leave out ${NAMES.p5}` }).click();
    await expect(studies.getByRole("button", { name: `Put back ${NAMES.p5}` })).toBeVisible();
    expect(excluded()).toEqual(["p5"]);
    await expect(studies.getByText(KEPT)).toBeVisible();
  });

  test("confirms the rows without naming a number, for a run", async ({ page }) => {
    const { studies } = await open(page, { fixture: uncountedFixture(), uncounted: true });
    await studies.getByRole("button", { name: "Confirm these rows as inputs" }).click();
    await expect(studies.getByText("confirmed · rev 1")).toBeVisible();
    await expect(page.getByRole("button", { name: "Run" })).toBeVisible();
  });

  test("says so when its filters keep no row, and withholds the confirmation", async ({ page }) => {
    const fixture = uncountedFixture();
    fixture.specs = fixture.specs.map((spec) => ({
      ...spec,
      selection: spec.selection && { ...spec.selection, outcome: spec.selection.outcome && { ...spec.selection.outcome, values: ["nothing"] } },
    }));
    const { studies } = await open(page, { fixture, uncounted: true });
    await expect(studies.getByText("No row matches these filters. Change them under Your data to keep some.")).toBeVisible();
    await expect(studies.getByRole("button", { name: "Confirm these rows as inputs" })).toBeDisabled();
  });

  test("says when the run its selection names is not there", async ({ page }) => {
    const fixture = uncountedFixture();
    fixture.specs = fixture.specs.map((spec) => ({ ...spec, selection: spec.selection && { ...spec.selection, runId: "run-gone" } }));
    const { studies } = await open(page, { fixture, uncounted: true });
    await expect(studies.getByText("The run or schema version this selection names is not there, so its rows cannot be counted.")).toBeVisible();
    await expect(studies.getByText(/Counting/)).toHaveCount(0);
    await expect(studies.getByRole("button", { name: "Confirm these rows as inputs" })).toBeDisabled();
  });
});

test("the toggle shows the table the model runs on: a row per study, each arm's events and total, the row ids, and missing where an arm is not read", async ({ page }) => {
  const counts = derivedCountsFixture({ mode: "stated", includeDerived: true });
  const bare = { ...counts, results: counts.results.map((result) => (result.paperId === "p5" ? { ...result, rows: result.rows.map((row) => ({ ...row, cells: row.cells.filter((cell) => cell.field !== "n_events") })) } : result)) };
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papersOf(COUNT_TITLES) }) }),
  );
  await serveFake(page, createFake({ fixture: bare }));
  await page.goto(`/topics/t1/topic-workbench/${COUNTS}`);
  const section = page.getByRole("region", { name: "Studies and data" });
  await expect(section.getByRole("grid", { name: "Studies" })).toBeVisible();

  await section.locator("label", { hasText: "Data the model runs on" }).click();
  const table = section.getByRole("grid", { name: "Data the model runs on" });
  await expect(section.getByRole("grid", { name: "Studies" })).toHaveCount(0);
  await expect(section.getByText("Confirm", { exact: false })).toHaveCount(0);
  await expect(table.getByRole("row")).toHaveCount(4);
  const first = table.getByRole("row").filter({ hasText: COUNT_NAMES.p1 });
  await expect(first).toContainText("12");
  await expect(first).toContainText("7");
  await expect(first).toContainText("80");
  await expect(first).toContainText(armKey("p1", "exposed"));
  await expect(first).toContainText(armKey("p1", "unexposed"));
  await expect(table.getByRole("row").filter({ hasText: COUNT_NAMES.p5 }).getByText("missing").first()).toBeVisible();
  await page.mouse.move(0, 0);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await section.locator("label", { hasText: /^Studies$/ }).click();
  await expect(section.getByRole("grid", { name: "Studies" })).toBeVisible();
});
