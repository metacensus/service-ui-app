import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, json, settled, test } from "./app";
import { mapFrame } from "./mapFrame";

test.use({ signedIn: true });

const schemaFrame = {
  version: "s1",
  sha256: "",
  entities: [{ name: "arm", parent: "", key: [], fields: [{ name: "label" }] }],
};

const rows = (entity: string, field: string, text: string) => [
  { entity, key: "k1", parentKey: "", cells: [{ field, values: [{ kind: "Text", text }], evidenceKeys: [] }] },
];

const serve = async (page: Page, frame: unknown, resultRows: unknown[]) => {
  const run = { id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [{ paperId: "p1", publicationFileId: "", inputSha256: "" }], frames: [frame], seal: {} };
  const summary = { id: "res1", paperId: "p1", schemaVersion: "s1", rows: resultRows.length };
  const result = { id: "res1", topicId: "t1", runId: "r1", paperId: "p1", schemaVersion: "s1", evidence: [], rows: resultRows };
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) => route.fulfill(json({ items: [summary] })));
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/r1/review-set*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [{ id: "p1", topicId: "t1", publicationId: "pub1", authorId: "u1", publication: { id: "pub1", title: "A synthetic paper", published: { year: "", month: "", day: "", season: "", medlineDate: "" }, authors: [] } }] })),
  );
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
};

const mapRows = [
  { entity: "group", key: "g1", parentKey: "", cells: [{ field: "outcome_id", values: [{ kind: "Text", text: "outcome-a" }], evidenceKeys: [] }] },
  { entity: "finding", key: "f1", parentKey: "g1", cells: [{ field: "n_events", values: [{ kind: "Number", number: "12" }], evidenceKeys: [] }] },
];

test.describe("the paper's controls row", () => {
  test("holds search, Filters and the orderings, which reorder the tree", async ({ page }) => {
    await serve(page, mapFrame([{ name: "n_events" }]), mapRows);
    await expect(page.getByRole("searchbox", { name: "Search findings" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Filters" })).toBeVisible();
    const order = page.getByRole("group", { name: "Order" });
    await expect(order.getByRole("radio", { name: "Variant, then outcome" })).toBeChecked();
    const first = page.getByRole("treeitem").first();
    const before = await first.innerText();
    await order.getByText("Outcome, then variant").click();
    await expect(order.getByRole("radio", { name: "Outcome, then variant" })).toBeChecked();
    await expect(first).not.toHaveText(before);
    expect((await axe(page).include("[data-controls]").analyze()).violations).toEqual([]);
  });

  test("holds search and Filters alone when the run's schema is read", async ({ page }) => {
    await serve(page, schemaFrame, rows("arm", "label", "arm-a"));
    await expect(page.getByRole("treeitem").first()).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Search findings" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Filters" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Order" })).toHaveCount(0);
  });

  test("shows the filters that are on beside Filters, and clears one by keyboard", async ({ page }) => {
    await serve(page, mapFrame([{ name: "n_events" }]), mapRows);
    await page.getByRole("button", { name: "Filters" }).click();
    await settled(page);
    expect((await axe(page).include('[role="dialog"]').exclude("select").analyze()).violations).toEqual([]);
    await page.getByLabel("Review status").selectOption("open");
    await expect(page.getByText("Status: Open")).toBeVisible();
    expect((await axe(page).include("[data-controls]").analyze()).violations).toEqual([]);
    await page.keyboard.press("Escape");
    await settled(page);
    await expect(page.getByRole("button", { name: "Filters 1 on" })).toBeFocused();
    const remove = page.getByRole("button", { name: "Remove Status: Open" });
    await remove.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Status: Open")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Filters" })).toBeVisible();
  });

  test("picks a field from the Field list inside the Filters panel", async ({ page }) => {
    await serve(page, mapFrame([{ name: "n_events" }]), mapRows);
    await page.getByRole("button", { name: "Filters" }).click();
    await page.getByRole("combobox", { name: "Field" }).click();
    await page.getByRole("listbox", { name: "Suggestions Field" }).getByRole("option").first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /^Remove Field: / }).click();
    await expect(page.getByText(/^Field: /)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
  });
});
