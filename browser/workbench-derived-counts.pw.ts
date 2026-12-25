import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { papersOf } from "../src/features/workbench/fake/papers";
import { serveFake } from "../src/features/workbench/fake/serve";
import { COUNT_NAMES, COUNT_TITLES, SPEC, derivedCountsFixture } from "../src/features/workbench/your-data/derivedFixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 }, tolerated: [`${api}/topic/t1/analysis-spec/${SPEC}/confirmation`] });

async function open(page: Page, options: Parameters<typeof derivedCountsFixture>[0]) {
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papersOf(COUNT_TITLES) }) }),
  );
  await serveFake(page, createFake({ fixture: derivedCountsFixture(options) }));
  await page.goto(`/topics/t1/topic-workbench/${SPEC}`);
  await expect(page.getByRole("heading", { name: "Studies and data", level: 2 })).toBeVisible();
  return page.getByRole("region", { name: "Studies" });
}

const leaveOut = (studies: ReturnType<Page["getByRole"]>, paperId: keyof typeof COUNT_NAMES) => studies.getByRole("button", { name: `Leave out ${COUNT_NAMES[paperId]}` });

test("a derived count leaves every study the spec holds out, whatever the filters keep, and the page says which count and what to change", async ({ page }) => {
  const studies = await open(page, {});
  const note = studies.getByRole("note");
  await expect(note).toContainText("Every study is left out: the events count (n_events) is derived from the paper rather than reported in it");
  await expect(note).toContainText('set Values to "Reported and derived" or choose other Counts.');
  // p5's rows hold an outcome the filters drop; the worker still reads the study by its arm rows.
  for (const id of ["p1", "p2", "p5"] as const) await expect(leaveOut(studies, id)).toHaveCount(0);
  await expect(studies.getByText("The events count (n_events) is derived from the paper rather than reported in it").first()).toBeVisible();
  await expect(studies.getByRole("button", { name: `Put back ${COUNT_NAMES.p3}` })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a study whose arm rows hold no derived count stays, and the notice counts those left out", async ({ page }) => {
  const studies = await open(page, { cohort: true });
  await expect(studies.getByRole("note")).toContainText("3 studies the spec holds are left out: the events count (n_events) is derived from the paper rather than reported in it");
  await expect(leaveOut(studies, "p6")).toBeVisible();
  await expect(leaveOut(studies, "p1")).toHaveCount(0);
});

test("with derived values included the studies read as they did", async ({ page }) => {
  const studies = await open(page, { includeDerived: true });
  await expect(studies.getByText("derived from the paper")).toHaveCount(0);
  await expect(leaveOut(studies, "p1")).toBeVisible();
});

test("a count the run read from the paper is left out as a calculated one is", async ({ page }) => {
  const studies = await open(page, { mode: "read", evidence: ["q1"] });
  await expect(studies.getByRole("note")).toContainText("Every study is left out: the events count (n_events) is derived from the paper rather than reported in it");
  await expect(leaveOut(studies, "p1")).toHaveCount(0);
});

test("a count the run read from the paper is kept with derived values included", async ({ page }) => {
  const studies = await open(page, { mode: "read", evidence: ["q1"], includeDerived: true });
  await expect(studies.getByText("derived from the paper")).toHaveCount(0);
  await expect(leaveOut(studies, "p1")).toBeVisible();
});

test("a derived count's header is marked as derived, and a reported one's is not", async ({ page }) => {
  const calculated = await open(page, {});
  await expect(calculated.getByRole("columnheader", { name: "Exposure: n events · derived of n total" })).toBeVisible();
  const reported = await open(page, { mode: "stated", includeDerived: true });
  await expect(reported.getByRole("columnheader", { name: "Exposure: n events of n total" })).toBeVisible();
  await expect(reported.getByText("· derived")).toHaveCount(0);
});
