import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "" });
const batch = { name: "batch", parent: "", key: ["batch_id"], fields: [field("batch_id"), field("label"), field("notes")] };
const frame = { version: "s001", sha256: "sha256:11fa67f990", entities: [batch] };

type Paper = { id: string; family: string; rows: { cells: string[]; missing?: boolean }[] };
const cell = (name: string, missing: boolean) => ({
  field: name,
  values: [{ kind: missing ? "Missing" : "Text", text: "x", number: "", flag: false, missing: missing ? "not_reported" : "" }],
});
const rowOf = (paper: Paper, index: number) => ({
  entity: "batch",
  key: `${paper.id}-${index}`,
  parentKey: "",
  cells: paper.rows[index].cells.map((name) => cell(name, paper.rows[index].missing === true)),
});

/** Serves a run whose papers each read the one frame, the papers' cites made of their family and one year. */
const serve = async (page: Page, papers: Paper[]) => {
  const run = {
    id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
    papers: papers.map((paper) => ({ paperId: paper.id, publicationFileId: "f1", inputSha256: "" })),
    frames: [frame],
  };
  const results = papers.map((paper) => ({
    id: `res-${paper.id}`, paperId: paper.id, schemaVersion: "s001", topicId: "t1", runId: "r1", evidence: [],
    rows: paper.rows.map((_, index) => rowOf(paper, index)),
  }));
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: r.schemaVersion, rows: r.rows.length })) })),
  );
  for (const result of results) await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(
      json({
        items: papers.map((paper) => ({
          id: paper.id, topicId: "t1", publicationId: `pub-${paper.id}`, authorId: "u1",
          publication: { id: `pub-${paper.id}`, title: `Study ${paper.id}`, published: { year: "2023", month: "Mar", day: "4" }, authors: [{ family: paper.family, given: "A", literal: "", orcid: "" }] },
        })),
      }),
    ),
  );
};

const batchCard = (page: Page) => page.locator("button[data-table=batch]").locator("xpath=ancestor::article");

test("unticking a paper updates the tree's count, the strip's hollow ticks and the open drawer's row count", async ({ page }) => {
  // Aaron reads two rows with label, Baker one row with notes, Cole three rows with no value but a Missing batch_id.
  await serve(page, [
    { id: "p1", family: "Aaron", rows: [{ cells: ["batch_id", "label"] }, { cells: ["batch_id", "label"] }] },
    { id: "p2", family: "Baker", rows: [{ cells: ["batch_id", "notes"] }] },
    { id: "p3", family: "Cole", rows: [{ cells: ["batch_id"], missing: true }, { cells: ["batch_id"], missing: true }, { cells: ["batch_id"], missing: true }] },
  ]);
  await page.goto("/topics/t1/topic-review/schema");

  // The one frame is a line in the legend, with no choice to make.
  await expect(page.getByTestId("schema-legend")).toContainText("Schema s001 · 11fa67f9");
  await expect(page.getByTestId("schema-legend").getByRole("button")).toHaveCount(0);

  await page.getByRole("button", { name: "Papers · 3 of 3 shown" }).click();
  const filter = page.getByRole("dialog");
  await expect(filter.getByRole("checkbox")).toHaveCount(3);
  await expect(filter.getByRole("checkbox", { name: "2023 Aaron" })).toBeChecked();
  await expect(batchCard(page)).toContainText("6 rows");
  const strip = batchCard(page).locator("[data-strip]");
  await expect(strip).toHaveAccessibleName("3 fields, all filled; 1 key field, 2 text");
  await settled(page);
  await expect((await axe(page).analyze()).violations).toEqual([]);

  // A press outside closes the popover, so it closes before the table is pressed and opens again to untick.
  await page.keyboard.press("Escape");
  await page.locator("button[data-table=batch]").click();
  await expect(page.getByTestId("table-drawer").getByRole("heading", { level: 2 })).toHaveText("batch · 6 rows");
  await page.getByRole("button", { name: /^Papers · / }).click();

  await filter.getByRole("checkbox", { name: "2023 Cole" }).uncheck();
  await expect(page.getByRole("button", { name: "Papers · 2 of 3 shown" })).toBeVisible();
  await expect(batchCard(page)).toContainText("3 rows");
  await expect(page.getByTestId("table-drawer").getByRole("heading", { level: 2 })).toHaveText("batch · 3 rows");

  // Baker alone filled notes, so leaving Baker out leaves its tick hollow.
  await filter.getByRole("checkbox", { name: "2023 Baker" }).uncheck();
  await expect(batchCard(page)).toContainText("2 rows");
  await expect(strip).toHaveAccessibleName("3 fields, 1 never filled; 1 key field, 2 text");
  await expect(strip.locator("[data-filled=false]")).toHaveCount(1);
  await expect(page.getByTestId("table-drawer").getByRole("heading", { level: 2 })).toHaveText("batch · 2 rows");

  await filter.getByRole("button", { name: "None" }).click();
  await expect(batchCard(page)).toContainText("0 rows");
  await expect(page.getByRole("status").filter({ hasText: "No paper is shown" })).toBeVisible();
  await expect(strip.locator("[data-filled=true]")).toHaveCount(0);

  await filter.getByRole("button", { name: "All" }).click();
  await expect(batchCard(page)).toContainText("6 rows");
  await expect(page.getByRole("status").filter({ hasText: "No paper is shown" })).toHaveCount(0);
  await expect(strip).toHaveAccessibleName("3 fields, all filled; 1 key field, 2 text");
});

test("forty papers fold into a popover, and a search finds the ones to show", async ({ page }) => {
  const papers = Array.from({ length: 40 }, (_, i): Paper => ({ id: `p${i + 1}`, family: `Fam${i + 1}`, rows: [{ cells: ["batch_id"] }] }));
  await serve(page, papers);
  await page.goto("/topics/t1/topic-review/schema");

  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(batchCard(page)).toContainText("40 rows");
  await page.getByRole("button", { name: "Papers · 40 of 40 shown" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox")).toHaveCount(40);

  await dialog.getByRole("searchbox", { name: "Search papers" }).fill("Fam3");
  // Fam3 and Fam30 to Fam39.
  await expect(dialog.getByRole("checkbox")).toHaveCount(11);
  await dialog.getByRole("button", { name: "None" }).click();
  await dialog.getByRole("checkbox", { name: "2023 Fam3", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Papers · 1 of 40 shown" })).toBeVisible();
  await expect(batchCard(page)).toContainText("1 row");
});
