import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

test.use({
  signedIn: true,
  tolerated: [`${api}/topic/t1/protocol`, `${api}/topic/t1/run/r1/review-set`, `${api}/topic/t1/run/r2/review-set`],
});

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const run = (id: string, recorded: string) => ({ id, recorded, topicId: "t1", name: `run-${id}`, papers: [], frames: [], seal: {} });

/** Serves a topic with the given runs, each holding one paper's result. */
const serve = async (page: Page, runs: string[]) => {
  await page.route(`**${api}/topic/t1/run/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: runs.map((id, i) => run(id, `2026-12-0${i + 1}T00:00:00Z`)) })),
  );
  for (const id of runs) {
    await page.route(`**${api}/topic/t1/run/${id}/approved-run`, (route) =>
      route.fulfill(json({ topicId: "t1", runId: id, revision: 1, userId: "u1", removed: [] })),
    );
    await page.route(new RegExp(`${api}/topic/t1/run/${id}/result(\\?.*)?$`), (route) =>
      route.fulfill(json({ items: [{ id: `res-${id}`, paperId: "p1", schemaVersion: "s1", rows: 0 }] })),
    );
    await page.route(`**${api}/topic/t1/run/${id}/result/res-${id}`, (route) =>
      route.fulfill(json({ id: `res-${id}`, paperId: "p1", evidence: [], rows: [] })),
    );
  }
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [] })));
  await page.route(new RegExp(`${api}/topic/t1/(prop|vote|member)(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/protocol`, (route) => route.fulfill({ status: 404, body: "" }));
};

const stages = (page: Page) => page.getByRole("navigation", { name: "Topic stages" });
const tabs = (page: Page) => page.getByRole("navigation", { name: "Review sections" });

test("Extraction opens on Review, then on the tab the member left last", async ({ page }) => {
  await serve(page, ["r1"]);
  await page.goto("/topics/t1/topic-dashboard");
  await stages(page).getByRole("link", { name: "Extraction" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review$/);
  await expect(tabs(page).getByRole("link")).toHaveText(["Schema", "Review", "Results", "Data"]);
  await expect(tabs(page).getByRole("link", { name: "Review" })).toHaveAttribute("aria-current", "page");

  await tabs(page).getByRole("link", { name: "Data" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/data/);
  await expect(stages(page).getByRole("link", { name: "Extraction" })).toHaveAttribute("href", /\/topic-review\/data(\?|$)/);
  await stages(page).getByRole("link", { name: "Papers" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-papers/);

  await stages(page).getByRole("link", { name: "Extraction" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/data(\?|$)/);
  await expect(tabs(page).getByRole("link", { name: "Data" })).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => localStorage.getItem("metacensus:extraction-tab:t1"))).toBe("data");
});

test("the dashboard's links into Extraction open the tab the member left last", async ({ page }) => {
  await serve(page, ["r1"]);
  await page.goto("/topics/t1/topic-review/data");
  await expect(tabs(page).getByRole("link", { name: "Data" })).toHaveAttribute("aria-current", "page");
  await page.goto("/topics/t1/topic-dashboard");
  const run = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Run", level: 2 }) });
  await expect(run.getByRole("link", { name: "run-r1" })).toHaveAttribute("href", "/topics/t1/topic-review/data");
});

test("the old Extraction address opens Review, or the tab the member left last", async ({ page }) => {
  await serve(page, ["r1"]);
  await page.goto("/topics/t1/topic-extraction");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review$/);
  await expect(tabs(page).getByRole("link", { name: "Review" })).toHaveAttribute("aria-current", "page");

  await page.evaluate(() => localStorage.setItem("metacensus:extraction-tab:t1", "data"));
  await page.goto("/topics/t1/topic-extraction");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/data(\?|$)/);
  await expect(tabs(page).getByRole("link", { name: "Data" })).toHaveAttribute("aria-current", "page");
});

test("a stored Results tab opens Review while the topic has no results", async ({ page }) => {
  await serve(page, []);
  await page.addInitScript(() => localStorage.setItem("metacensus:extraction-tab:t1", "results"));
  await page.goto("/topics/t1/topic-dashboard");
  await expect(stages(page).getByRole("link", { name: "Extraction" })).toHaveAttribute("href", /\/topic-review(\?|$)/);
});

test("where touching localStorage throws, Extraction opens Review and a chosen tab renders", async ({ page }) => {
  await serve(page, ["r1"]);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
  });
  await page.goto("/topics/t1/topic-dashboard");
  const run = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Run", level: 2 }) });
  await expect(run.getByRole("link", { name: "run-r1" })).toHaveAttribute("href", "/topics/t1/topic-review");
  await stages(page).getByRole("link", { name: "Extraction" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review$/);
  await tabs(page).getByRole("link", { name: "Schema" }).click();
  await expect(page).toHaveURL(/\/topic-review\/schema/);
  await expect(tabs(page).getByRole("link", { name: "Schema" })).toHaveAttribute("aria-current", "page");
});

const pages = ["/topics/t1/topic-review", "/topics/t1/topic-review/data?mode=table", "/topics/t1/topic-review/schema", "/topics/t1/topic-review/results"];

// One test a page: a page's load and its scans are the work a test's time limit bounds, so a slow runner times out the page it is slow on, not the whole walk.
for (const path of pages)
  test(`${path} has the one run control beside the tabs`, async ({ page }) => {
    await serve(page, ["r1", "r2"]);
    await page.goto(path);
    await expect(page.getByRole("combobox", { name: "Run", exact: true })).toHaveCount(1);
    await expect(page.getByText(/^Run:/)).toHaveCount(0);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

test("choosing a run on the Schema page or a unit's page puts the run in the address", async ({ page }) => {
  await serve(page, ["r1", "r2"]);
  await page.goto("/topics/t1/topic-review/schema");
  await page.getByRole("combobox", { name: "Run", exact: true }).selectOption("r1");
  await expect(page).toHaveURL(/\/topic-review\/schema\?run=r1$/);
  await page.goto("/topics/t1/topic-review/units/u1?run=r1");
  await page.getByRole("combobox", { name: "Run", exact: true }).selectOption("r2");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\?run=r2$/);
});

test("on a desktop width the Run label and its picker share one line", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await serve(page, ["r1", "r2"]);
  await page.goto("/topics/t1/topic-review");
  const select = page.getByRole("combobox", { name: "Run", exact: true });
  const label = page.locator('label[for="extraction-run"]');
  const [l, s] = [(await label.boundingBox())!, (await select.boundingBox())!];
  expect(Math.abs(l.y + l.height / 2 - (s.y + s.height / 2))).toBeLessThan(l.height);
  expect(s.x).toBeGreaterThan(l.x + l.width - 1);
});

for (const path of pages)
  test(`${path} names the one run where the control sits`, async ({ page }) => {
    await serve(page, ["r1"]);
    await page.goto(path);
    await expect(page.getByText("Run: run-r1")).toHaveCount(1);
    await expect(page.getByRole("combobox", { name: "Run", exact: true })).toHaveCount(0);
  });

test("at 375px the run control wraps under the tabs", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await serve(page, ["r1", "r2"]);
  await page.goto("/topics/t1/topic-review");
  const select = page.getByRole("combobox", { name: "Run", exact: true });
  await expect(select).toBeVisible();
  const box = (await select.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
