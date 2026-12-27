import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { HEADS, tallyFixture } from "../src/features/workbench/your-data/tallyFixtures";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

test.beforeEach(({ page }) =>
  page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })),
);

async function open(page: Page) {
  const fake = createFake({ fixture: tallyFixture() });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();
  return { fake, yourData, saved: () => fake.state().specs.filter((s) => s.id === "as2").at(-1)! };
}

test("a chosen total shows on the Exposure and Comparator lines and in the editor's column, and survives a reload", async ({ page }) => {
  const { fake, yourData, saved } = await open(page);
  const arms = [yourData.getByRole("button", { name: /^Exposure variant/ }), yourData.getByRole("button", { name: /^Comparator wild type/ })];
  for (const arm of arms) await expect(arm).not.toContainText(HEADS);
  const rows = saved().selection!.outcome;
  const before = fake.state().specs.filter((s) => s.id === "as2").length;

  await yourData.getByRole("button", { name: /^Exposure variant/ }).click();
  const editor = page.getByRole("region", { name: "Edit Exposure" });
  await expect(editor.getByRole("columnheader", { name: HEADS })).toBeHidden();
  await editor.getByRole("button", { name: "Total a number" }).click();
  await editor.getByRole("button", { name: HEADS, exact: true }).click();

  await expect.poll(() => saved().selection!.tally).toBe(HEADS);
  expect(fake.state().specs.filter((s) => s.id === "as2")).toHaveLength(before + 1);
  expect(saved().selection!.outcome).toEqual(rows);
  for (const arm of arms) await expect(arm).toContainText(new RegExp(`\\d+ rows? · \\d+ papers? · \\d+ ${HEADS}`));
  await expect(editor.getByRole("status")).toContainText(new RegExp(`· \\d+ ${HEADS}`));
  await expect(editor.getByRole("columnheader").filter({ has: page.getByLabel("Total of") })).toBeVisible();
  await expect(yourData.getByRole("button", { name: /^Tally/ })).toContainText(HEADS);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.reload();
  for (const arm of [page.getByRole("button", { name: /^Exposure variant/ }), page.getByRole("button", { name: /^Comparator wild type/ })])
    await expect(arm).toContainText(new RegExp(`· \\d+ ${HEADS}`));
});

test("None clears the total and changes no row or result", async ({ page }) => {
  const { yourData, saved } = await open(page);
  await yourData.getByRole("button", { name: /^Tally/ }).click();
  const editor = page.getByRole("region", { name: "Edit Tally" });
  await editor.getByRole("button", { name: "Total a number" }).click();
  await editor.getByRole("button", { name: HEADS, exact: true }).click();
  await expect.poll(() => saved().selection!.tally).toBe(HEADS);
  const arm = yourData.getByRole("button", { name: /^Exposure variant/ });
  const rowsAndPapers = (await arm.textContent())!.match(/\d+ rows? · \d+ papers?/)![0];

  await editor.getByLabel("Total of").selectOption("");
  await expect.poll(() => saved().selection!.tally).toBe("");
  await expect(arm).not.toContainText(HEADS);
  await expect(arm).toContainText(rowsAndPapers);
  await expect(editor.getByRole("button", { name: "Total a number" })).toBeVisible();
});
