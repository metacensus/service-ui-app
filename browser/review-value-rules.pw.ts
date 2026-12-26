import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";
import { shown } from "./pdf";
import { arm1, cases, eventsFromArms, mg, number, serve, type Cell, type File } from "./valueRulesCases";

test.use({ signedIn: true, tolerated: [`${api}/topic/t1/runs/r1/working-set`, `${api}/publication/pub1/file/f1`] });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

/** Serves one case's finding and a review item covering its value, then opens the unit page. */
const openUnit = async (page: Page, name: keyof typeof cases, cell: Cell = cases[name].cell, file?: File) => {
  const { field, mode } = cases[name];
  await serve(page, mode, [cell], field, file);
  const item = { key: "i1", kind: "value", selected: true, contentSha256: "", mandatory: false, tier: "", seconds: 0, summary: "Check the value.", evidenceKeys: [], covers: [{ rowKey: "f1", field }] };
  await page.route(new RegExp(`${api}/topic/t1/run/r1/review-set(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: [{ id: "rs1", topicId: "t1", runId: "r1", paperId: "p1", reviewItems: [item] }] })),
  );
  await page.route(`**${api}/topic/t1/runs/r1/working-set`, (route) =>
    route.fulfill(json({ topic_id: "t1", run_id: "r1", revision: 1, members: [{ paper_id: "p1", membership: "active", decision_origin: "default", reason: null, actor: null, changed_at: null }], history: [] })),
  );
  await page.goto(`/topics/t1/topic-review/units/${encodeURIComponent("p1 i1")}?run=r1`);
  const detail = page.getByTestId("value-detail");
  await expect(detail).toBeVisible();
  return detail;
};

test("a value the rules made lists them as numbered steps with their passages, in place of the empty derivation and reasoning lines", async ({ page }) => {
  const detail = await openUnit(page, "one-rule");
  await expect(detail.getByRole("heading", { name: "How the extraction reached this value" })).toBeVisible();
  await expect(detail.getByText("The extraction applied this rule to reach this value.")).toBeVisible();
  const step = detail.getByRole("list", { name: "Rules in the order applied" }).locator("> li");
  await expect(step).toHaveCount(1);
  await expect(step.getByRole("heading")).toHaveText(/^events_from_arm_counts\s*v1$/);
  await expect(step.getByRole("button", { name: "Show in paper" })).toHaveCount(2);
  await expect(page.getByText("Reasoning")).toHaveCount(0);
  await expect(page.getByText("none recorded")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a rule's passage opens in the unit page's paper pane", async ({ page }) => {
  const detail = await openUnit(page, "one-rule");
  await detail.getByRole("button", { name: "Show in paper" }).first().click();
  await expect(page.getByRole("region", { name: "Page 1" })).toBeVisible();
  await expect(page.getByText(arm1).first()).toBeVisible();
  // The paper finds the passage by its quote, so the pane does not say it is not found.
  await expect(page.locator("[data-mark]").first()).toBeVisible();
  await expect(page.getByText("Not found")).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/review-open.png` });
});

test("a value with no rule shows its value line only, and says nothing of rules", async ({ page }) => {
  const detail = await openUnit(page, "source-only");
  await expect(detail.getByText("Mg")).toBeVisible();
  await expect(detail.getByRole("heading", { name: "How the extraction reached this value" })).toHaveCount(0);
  await expect(page.getByText(/no rule|Reasoning|Derivation/i)).toHaveCount(0);
  if (process.env.SHOTS) {
    // The pane's search of the paper has finished.
    await expect(page.getByText("Approximate").first()).toBeVisible();
    await page.getByRole("heading", { name: "Where the value comes from" }).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await expect(detail.getByText("Value", { exact: true })).toBeInViewport();
    await page.screenshot({ path: `${process.env.SHOTS}/review-none.png` });
  }
});

test("a passage an earlier step showed is a short line that names the step, and opens the paper", async ({ page }) => {
  const detail = await openUnit(page, "two-rules");
  const second = detail.getByRole("list", { name: "Rules in the order applied" }).locator("> li").nth(1);
  const line = second.getByRole("button", { name: /Used the passage in step 1/ });
  await expect(line).toBeVisible();
  await expect(second.getByText(`“${mg}”`, { exact: true })).toHaveCount(0);
  await line.click();
  await expect(page.locator("[data-mark]").first()).toBeVisible();
});

for (const [width, height] of [[1440, 900], [1920, 1080], [390, 844]] as const)
  test(`after a press the value, the rules and the marked line are all on screen at ${width}x${height}`, async ({ page }) => {
    test.fixme(width === 1440, "library-ui's paper pane does not scroll a shown passage into view.");
    test.fixme(width === 390, "Below tablet width library-ui's ReviewLayout opens the paper in a full-width drawer over the review; this waits on ReviewLayout gaining a stacked narrow layout.");
    await page.setViewportSize({ width, height });
    const detail = await openUnit(page, "one-rule");
    await detail.getByRole("button", { name: "Show in paper" }).first().click();
    const mark = page.locator("[data-mark]").first();
    await expect(mark).toBeVisible();
    await shown(mark);
    await expect(detail.getByRole("heading", { name: /events_from_arm_counts/ })).toBeInViewport();
    await expect(detail.getByText("Value", { exact: true })).toBeInViewport();
  });

test("opening a rule's passage keeps the question the reviewer is on", async ({ page }) => {
  await serve(page, "computed", [{ values: [number("21")], evidenceKeys: [], derivations: [eventsFromArms] }], "n_events");
  const item = { key: "i1", kind: "row", selected: true, contentSha256: "", mandatory: false, tier: "", seconds: 0, summary: "Check the row.", evidenceKeys: [], covers: [{ rowKey: "g1", field: "outcome_id" }, { rowKey: "f1", field: "n_events" }] };
  await page.route(new RegExp(`${api}/topic/t1/run/r1/review-set(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: [{ id: "rs1", topicId: "t1", runId: "r1", paperId: "p1", reviewItems: [item] }] })),
  );
  await page.route(`**${api}/topic/t1/runs/r1/working-set`, (route) =>
    route.fulfill(json({ topic_id: "t1", run_id: "r1", revision: 1, members: [{ paper_id: "p1", membership: "active", decision_origin: "default", reason: null, actor: null, changed_at: null }], history: [] })),
  );
  await page.goto(`/topics/t1/topic-review/units/${encodeURIComponent("p1 i1")}?run=r1`);
  const focus = page.getByTestId("task-focus-question");
  await page.getByTestId("task-question").nth(1).click();
  await expect(focus).toContainText("n_events = 21");
  const detail = page.getByTestId("value-detail");
  await detail.getByRole("button", { name: "Show in paper" }).first().click();
  await expect(page.locator("[data-mark]").first()).toBeVisible();
  await expect(focus).toContainText("n_events = 21");
  await expect(detail.getByRole("heading", { name: /events_from_arm_counts/ })).toBeVisible();
});

test("a passage the PDF could not be searched for says why, and nothing is thrown", async ({ page }) => {
  const detail = await openUnit(page, "one-rule", undefined, "corrupt");
  await detail.getByRole("button", { name: "Show in paper" }).first().click();
  await expect(page.getByText(/The PDF couldn't be read/).first()).toBeVisible({ timeout: 15000 });
});

test("Review's value view shows the columns a rule used", async ({ page }) => {
  const detail = await openUnit(page, "also-used");
  await expect(detail.getByText("Also used: n 40 · age_range")).toBeVisible();
});

test("Review's value view says a change of the columns set the value", async ({ page }) => {
  const detail = await openUnit(page, "migrated");
  await expect(detail.getByText("Set when the columns changed to s002.")).toBeVisible();
  await expect(detail.getByText("No passage was recorded for it.")).toBeVisible();
});

test("Review's value view says nothing of a change for a value without a migration", async ({ page }) => {
  const detail = await openUnit(page, "one-rule");
  await expect(detail.getByText("Set when the columns changed")).toHaveCount(0);
});

test("Review's value view shows the note beside the rules and their passages for a migrated value that has rules", async ({ page }) => {
  const detail = await openUnit(page, "migrated-ruled");
  await expect(detail.getByText("Set when the columns changed to s002.")).toBeVisible();
  await expect(detail.getByText("No passage was recorded for it.")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Show in paper" })).toHaveCount(2);
});

test("Review's value view shows no note for a migrated value that cites a passage of its own", async ({ page }) => {
  const detail = await openUnit(page, "migrated-cited");
  await expect(detail.getByText("Set when the columns changed")).toHaveCount(0);
});

test("a task of two questions shows its Decision group in the first view at 375x812", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await serve(page, "computed", [{ values: [number("21")], evidenceKeys: [], derivations: [eventsFromArms] }], "n_events");
  // A member, so the page draws no join band above the task.
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`**${api}/user/u1`, (route) => route.fulfill(json({ id: "u1", content: { name: "Test User" } })));
  const item = { key: "i1", kind: "row", selected: true, contentSha256: "", mandatory: false, tier: "", seconds: 0, summary: "Check the row.", evidenceKeys: [], covers: [{ rowKey: "g1", field: "outcome_id" }, { rowKey: "f1", field: "n_events" }] };
  await page.route(new RegExp(`${api}/topic/t1/run/r1/review-set(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: [{ id: "rs1", topicId: "t1", runId: "r1", paperId: "p1", reviewItems: [item] }] })),
  );
  await page.route(`**${api}/topic/t1/runs/r1/working-set`, (route) =>
    route.fulfill(json({ topic_id: "t1", run_id: "r1", revision: 1, members: [{ paper_id: "p1", membership: "active", decision_origin: "default", reason: null, actor: null, changed_at: null }], history: [] })),
  );
  await page.goto(`/topics/t1/topic-review/units/${encodeURIComponent("p1 i1")}?run=r1`);
  await expect(page.getByTestId("task-focus-question")).toBeVisible();
  await expect(page.getByRole("group", { name: "Decision" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("task-scope")).toContainText("2 questions");
  await expect(page.getByTestId("task-scope")).toContainText("one decision covers every question.");
});
