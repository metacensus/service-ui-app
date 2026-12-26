import { apiPrefix as api, Provenance_Act, type Judgment, type Paper, type Publication, type UserSigned } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

// Review states its progress once and lists the open tasks in the order Start next follows.
test.use({ signedIn: true });

const publication: Publication = {
  id: "pub1",
  recorded: "2026-01-01T00:00:00Z",
  identifiers: [],
  title: "Synthetic sleep study",
  journal: "Journal of Examples",
  published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
  abstract: "",
  authors: [],
};
const paper = { id: "p1", recorded: "2026-01-01T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication } as Paper;
const reviewer: UserSigned = { id: "u2", recorded: "2026-01-01T00:00:00Z", content: { name: "Bea Reviewer", email: "bea@example.com", country: "US" } };
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

const item = (key: string, kind: string, mandatory: boolean, summary: string) => ({
  key, kind, selected: true, mandatory, seconds: 0, summary, evidenceKeys: ["a1"],
  covers: [{ rowKey: "s1", field: "Sample size" }],
});
const items = [item("k1", "value", false, "Plain judgment"), item("k2", "value", true, "Required judgment"), item("k3", "row", false, "Row judgment")];

const decide = (itemKey: string, time: string): Judgment => ({
  id: `j-${itemKey}`, topicId: "t1", runId: "r1", userId: "u2", itemKey, contentSha256: "",
  acts: [{ producer: { userId: "u2", runId: "", role: "", tool: "" }, act: Provenance_Act.Confirmed, method: "read", note: "", time }],
  corrected: [],
});

async function serve(page: Page, judgments: Judgment[]) {
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: [{ id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [], seal: {} }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) => route.fulfill(json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "s1", rows: 0 }] })));
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) =>
    route.fulfill(json({
      id: "res1", paperId: "p1",
      evidence: [{ key: "a1", kind: "Quote", ref: "", at: "Methods", text: "We enrolled 120 adults." }],
      rows: [{ entity: "Study", key: "s1", parentKey: "", cells: [{ field: "Sample size", values: [{ kind: "Number", number: "120" }], evidenceKeys: ["a1"] }] }],
    })),
  );
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
  await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/r1/review-set*`, (route) => route.fulfill(json({ items: [{ id: "rs1", paperId: "p1", reviewItems: items }] })));
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u2" }] })));
  await page.route(`**${api}/user/u2`, (route) => route.fulfill(json(reviewer)));
  await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) => route.fulfill(json({ items: judgments })));
}

const rows = (page: Page) => page.getByTestId("review-task-list").locator("li");

test("Review states its progress once, beside Start next task, over the open list in Start next's order", async ({ page }) => {
  await serve(page, [decide("k3", "2026-12-02T00:00:00Z")]);
  await page.goto("/topics/t1/topic-review");
  await expect(page.getByTestId("review-progress")).toContainText("2 left · 1 of 3 decided");
  await expect(page.getByText(/Progress|To check/)).toHaveCount(0);
  await expect(page.getByText("Tasks are grouped by kind; within each kind, required tasks come first, then those the run selected for a check.")).toBeVisible();
  await expect(page.getByText(/Reviewing as/)).toBeVisible();

  // Status opens on Open, and the list is never collapsed.
  await expect(page.getByRole("radio", { name: "Open" })).toBeChecked();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Required");
  await expect(rows(page).first()).toContainText("Required judgment");
  await expect(page.getByText(/^Showing \d/)).toHaveCount(0);

  // Start next opens the first row's task.
  const first = await rows(page).first().locator("[data-task-id]").getAttribute("data-task-id");
  await page.getByRole("link", { name: "Start next task" }).click();
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(first!).replace(/%20/g, "(%20|\\+)")));
});

test("the kind filter narrows the list and says so", async ({ page }) => {
  await serve(page, []);
  await page.goto("/topics/t1/topic-review");
  await expect(rows(page)).toHaveCount(3);
  const kinds = await page.getByLabel("Kind").locator("option").allTextContents();
  expect(kinds[0]).toBe("All kinds");
  await page.getByLabel("Kind").selectOption({ index: 1 });
  await expect(page.getByText(/^Showing \d+ of 3$/)).toBeVisible();
});

test("Decided lists the newest decision first, with who decided it and when", async ({ page }) => {
  await serve(page, [decide("k1", "2026-12-01T00:00:00Z"), decide("k2", "2026-12-03T00:00:00Z")]);
  await page.goto("/topics/t1/topic-review");
  await page.getByRole("radio", { name: "Decided" }).check({ force: true });
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Required judgment");
  await expect(rows(page).first().getByTestId("decided-line")).toContainText(/Decided by .*Bea Reviewer.*: approved on 3 Dec 2026/);
  await expect(rows(page).last().getByTestId("decided-line")).toContainText("1 Dec 2026");
});

test("when every task is decided, one notice leads to the results and Analysis", async ({ page }) => {
    await serve(page, items.map((i, n) => decide(i.key, `2026-12-0${n + 1}T00:00:00Z`)));
    await page.goto("/topics/t1/topic-review");
    await expect(page.getByTestId("review-progress")).toContainText("0 left · 3 of 3 decided");
    const notice = page.getByTestId("all-decided");
    await expect(notice).toContainText("Every task to check is decided.");
    await expect(page.getByText("All tasks to check are decided")).toHaveCount(0);
    await expect(page.getByText("No tasks match these filters.")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Start next task" })).toHaveCount(0);
    await expect(notice.getByRole("link", { name: "Read the results" })).toHaveAttribute("href", /\/topics\/t1\/topic-review\/results/);
    await expect(notice.getByRole("link", { name: "Go to Analysis" })).toHaveAttribute("href", "/topics/t1/topic-analysis");
    expect((await axe(page).analyze()).violations).toEqual([]);
});

test("at 375px the header, filters and rows fit the page", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await serve(page, [decide("k3", "2026-12-02T00:00:00Z")]);
  await page.goto("/topics/t1/topic-review");
  await expect(rows(page)).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
