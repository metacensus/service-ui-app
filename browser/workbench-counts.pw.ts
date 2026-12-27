import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { papersOf } from "../src/features/workbench/fake/papers";
import { serveFake } from "../src/features/workbench/fake/serve";
import { TITLES, SPEC as STUDIES, studiesFixture } from "../src/features/workbench/studies/fixtures";
import { COUNT_NAMES, COUNT_TITLES, SPEC } from "../src/features/workbench/your-data/derivedFixtures";
import { ARMS_SPEC, countsFixture } from "../src/features/workbench/your-data/countsFixtures";
import { axe, expect, settled, test } from "./app";

test.use({
  signedIn: true,
  viewport: { width: 1440, height: 900 },
  tolerated: [SPEC, ARMS_SPEC, STUDIES].map((id) => `${api}/topic/t1/analysis-spec/${id}/confirmation`),
});

/** Opens `spec`'s Counts popover, and reads its revisions and studies as the fake holds them. */
async function open(page: Page, spec: string) {
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papersOf(COUNT_TITLES) }) }),
  );
  const fake = createFake({ fixture: countsFixture() });
  await serveFake(page, fake);
  await page.goto(`/topics/t1/topic-workbench/${spec}`);
  await page.getByRole("region", { name: "Your data" }).getByRole("button", { name: /Counts n_events of n_total/ }).click();
  const revisions = () => fake.state().specs.filter((s) => s.id === spec);
  const studies = () => revisions().at(-1)!.comparability!.studies.map((study) => study.paperId);
  return { revisions, studies, latest: () => revisions().at(-1)! };
}

async function pick(page: Page, events: string, total: string) {
  await page.getByLabel("Events", { exact: true }).selectOption(events);
  await page.getByLabel("Total", { exact: true }).selectOption(total);
}

test("both fields changed over studies whose rows hold them save in one revision, the studies unchanged", async ({ page }) => {
  const { revisions, studies, latest } = await open(page, ARMS_SPEC);
  const before = revisions().length;
  await pick(page, "n_total", "n_other");
  await page.getByRole("button", { name: "Save counts", exact: true }).click();
  await expect(page.getByRole("region", { name: "Your data" }).getByRole("button", { name: /Counts n_total of n_other/ })).toBeVisible();
  expect(revisions()).toHaveLength(before + 1);
  expect(latest().selection?.counts).toEqual({ events: "n_total", total: "n_other" });
  expect(studies()).toEqual(["p1", "p2", "p3", "p5"]);
});

test("a study whose rows lack a field is named, nothing is saved, and removing it saves the counts in one revision", async ({ page }) => {
  const { revisions, studies, latest } = await open(page, SPEC);
  const before = revisions().length;
  await page.getByLabel("Total", { exact: true }).selectOption("n_other");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("1 study can't be read with these counts:");
  await expect(alert).toContainText(`${COUNT_NAMES.p6}: the rows it compares have no n_other field. They hold n_events, n_total and cases.`);
  await expect(alert).toContainText("Choose fields these rows hold, or remove these studies from the spec. A study left out still counts. The agent can propose a removed study again. Counts stay n_events of n_total until you do.");
  await expect(page.getByRole("button", { name: "Save counts", exact: true })).toBeDisabled();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  expect(revisions()).toHaveLength(before);

  await page.getByRole("button", { name: "Remove 1 study and save counts" }).click();
  await expect(page.getByRole("region", { name: "Your data" }).getByRole("button", { name: /Counts n_events of n_other/ })).toBeVisible();
  await expect(alert).toBeHidden();
  expect(revisions()).toHaveLength(before + 1);
  expect(latest().selection?.counts).toEqual({ events: "n_events", total: "n_other" });
  expect(studies()).toEqual(["p1", "p2", "p3", "p5"]);
});

test("a study the spec leaves out is named too, since leaving it out does not spare it", async ({ page }) => {
  const { revisions } = await open(page, SPEC);
  const before = revisions().length;
  await pick(page, "cases", "n_total");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("4 studies can't be read with these counts:");
  await expect(alert).toContainText(`${COUNT_NAMES.p3} (left out): the rows it compares have no cases field. They hold n_events, n_total and n_other.`);
  await expect(page.getByRole("button", { name: "Remove 4 studies and save counts" })).toBeVisible();
  expect(revisions()).toHaveLength(before);
});

test("No counts over studies that name a row for each group names them and saves nothing", async ({ page }) => {
  const { revisions, latest } = await open(page, ARMS_SPEC);
  const before = revisions().length;
  await page.getByRole("button", { name: "No counts" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("4 studies can't be read without counts:");
  await expect(alert).toContainText(`${COUNT_NAMES.p1}: it names a row for each group, and without counts it names one row.`);
  await expect(alert).toContainText("Remove these studies from the spec, or ask the agent to choose their rows again. The agent can propose a removed study again. Counts stay n_events of n_total until you do.");
  await expect(page.getByRole("button", { name: "Remove 4 studies and clear counts" })).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  expect(revisions()).toHaveLength(before);
  expect(latest().selection?.counts).toEqual({ events: "n_events", total: "n_total" });
});

test("with Counts unset the list says why it shows no number, and its link focuses the Counts control", async ({ page }) => {
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papersOf(TITLES) }) }));
  await serveFake(page, createFake({ fixture: studiesFixture() }));
  await page.goto(`/topics/t1/topic-workbench/${STUDIES}`);
  const studies = page.getByRole("region", { name: "Studies and data" });
  await expect(studies.getByText("No numbers are shown because", { exact: false })).toBeVisible();
  await studies.getByRole("button", { name: "Counts", exact: true }).click();
  await expect(page.locator("#wb-counts button")).toBeFocused();
  await studies.locator("label", { hasText: "Data the model runs on" }).click();
  await expect(studies.getByText("No numbers are shown because", { exact: false })).toBeVisible();
});
