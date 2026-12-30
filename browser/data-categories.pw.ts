import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { runLabel } from "../src/features/extraction/runModel";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const entry = (id: string, label: string) => ({ id, label, status: "Active", scope: "", excludes: "", aliases: [], broader: "", components: [], attributes: [] });
const term = (id: string) => ({ kind: "Term", term: { vocabulary: "dose.route", id, printed: "" } });
const cell = (field: string, ...values: unknown[]) => ({ field, values, evidenceKeys: [] });

const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
  papers: [],
  frames: [{ version: "v1", sha256: "", entities: [
    { name: "dose", parent: "", key: ["dose_id"], fields: [{ name: "dose_id", type: "string", description: "", mode: "stated", required: false, vocabulary: "" }, { name: "route_id", type: "string", description: "", mode: "stated", required: false, vocabulary: "dose.route" }] },
  ] }],
};
const vocabulary = {
  id: "dose.route", topicId: "t1", runId: "r1", name: "dose.route", version: "v001", sha256: "", closed: true, authority: "",
  entries: [entry("oral", "Oral"), entry("iv", "Intravenous"), entry("im", "Intramuscular")], retired: [],
};
const resultOf = (id: string, paperId: string, routes: string[]) => ({
  id, topicId: "t1", runId: "r1", paperId, schemaVersion: "v1", evidence: [],
  rows: routes.map((route, i) => ({ entity: "dose", key: `d${i}`, parentKey: "", cells: [cell("dose_id", { kind: "Text", text: `dose-${i}` }), cell("route_id", term(route))] })),
});
const results = [resultOf("res1", "p1", ["oral", "oral"]), resultOf("res2", "p2", ["iv"])];

/** Serves the run; p2's result waits on `held` when given. */
const serve = async (page: Page, held?: Promise<void>, publicationOf = (id: string) => ({ id: `pub-${id}`, title: `Paper ${id}`, published: { year: "", month: "", day: "", season: "", medlineDate: "" }, authors: [] as unknown[] })) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [vocabulary] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: "v1", rows: r.rows.length })) })),
  );
  for (const result of results)
    await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, async (route) => {
      if (result.paperId === "p2") await held;
      await route.fulfill(json(result));
    });
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: ["p1", "p2"].map((id) => ({ id, topicId: "t1", publicationId: `pub-${id}`, authorId: "u1", publication: publicationOf(id) })) })),
  );
};

test("the page names the run it reads, and when it was recorded", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/data");
  await expect(page.getByText(`Run: ${runLabel(run)}`, { exact: true })).toBeVisible();
});

test("choosing a category lists the papers whose findings hold it, and the chip counts them", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/data?mode=table");
  const oral = page.getByRole("button", { name: /^Oral/ });
  await expect(oral).toContainText("1");
  await expect(page.getByRole("button", { name: /^Intravenous/ })).toContainText("1");
  await oral.click();
  await expect(page.getByRole("heading", { name: "1 paper" })).toBeVisible();
  await expect(page.getByText(/n\.d\.\sPaper p1/).first()).toBeVisible();
  await expect(page.getByText(/n\.d\.\sPaper p2/)).toHaveCount(0);
});

test("two papers of one year and surname read 2023a Smith and 2023b Smith in the picker and the rows", async ({ page }) => {
  await serve(page, undefined, (id) => ({
    id: `pub-${id}`,
    title: `Trial ${id}`,
    published: { year: "2023", month: "", day: "", season: "", medlineDate: "" },
    authors: [{ family: "Smith", given: "Ada", literal: "", orcid: "" }],
  }));
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await expect(page.getByRole("link", { name: /2023a\sSmith/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /2023b\sSmith/ })).toBeVisible();
  // A link holds no button: the name opens the paper, the button beside it opens the findings.
  await expect(page.locator("button a, a button")).toHaveCount(0);
  await page.getByRole("radio", { name: "One paper" }).check({ force: true });
  await expect(page.getByRole("option", { name: /2023a\sSmith/ })).toBeAttached();
  await expect(page.getByRole("option", { name: /2023b\sSmith/ })).toBeAttached();
});

const chip = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label}`) });

test("a chip tells a category held, not counted, none and held only elsewhere apart", async ({ page }) => {
  // Axe scans each state in both colour schemes, which takes seconds on the cluster runner.
  test.slow();
  let release = () => {};
  await serve(page, new Promise((resolve) => (release = resolve)));
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await expect(chip(page, "Oral")).toContainText("1");
  await expect(chip(page, "Intravenous")).toHaveAccessibleName("Intravenous, not counted");
  await expect(page.getByRole("meter", { name: "Papers counted" })).toHaveAttribute("aria-valuetext", "1 of 2");
  expect((await axe(page).analyze()).violations).toEqual([]);

  release();
  await expect(chip(page, "Intravenous")).toContainText("1");
  await expect(chip(page, "Intramuscular")).toHaveAccessibleName("Intramuscular, none");
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.getByRole("radio", { name: "One paper" }).check({ force: true });
  await expect(chip(page, "Intravenous")).toHaveAccessibleName("Intravenous, 1 other, none in this paper");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test.describe("when one paper's result is not served", () => {
  test.use({ tolerated: [`${api}/topic/t1/run/r1/result/res2`] });

  test("the table lists both papers, the other stays filterable, and the meter counts what is covered in caution", async ({ page }) => {
    await serve(page);
    await page.route(`**${api}/topic/t1/run/r1/result/res2`, (route) => route.fulfill({ status: 500, body: "boom" }));
    await page.goto("/topics/t1/topic-review/data?mode=table");
    await expect(page.locator(".mc-meter-caution").getByRole("meter", { name: "Papers counted" })).toHaveAttribute("aria-valuetext", "1 of 2", { timeout: 15_000 });
    await expect(chip(page, "Intravenous")).toHaveAccessibleName("Intravenous, not counted");
    expect((await axe(page).analyze()).violations).toEqual([]);
    await expect(chip(page, "Oral")).toContainText("1");
    await chip(page, "Oral").click();
    await expect(page.getByRole("heading", { name: "1 paper" })).toBeVisible();
    await expect(page.getByText(/n\.d\.\sPaper p1/).first()).toBeVisible();
  });
});

test("a long vocabulary leads with the categories papers hold, holds the rest behind a disclosure, and is searched", async ({ page }) => {
  // Axe scans each state in both colour schemes, which takes seconds on the cluster runner.
  test.slow();
  await serve(page);
  const fillers = Array.from({ length: 12 }, (_, i) => ({ ...entry(`r${i}`, `Route ${i}`), aliases: i === 0 ? ["IO"] : [] }));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) =>
    route.fulfill(json({ items: [{ ...vocabulary, entries: [...vocabulary.entries, ...fillers] }] })),
  );
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await expect(chip(page, "Oral")).toContainText("1");
  await expect(page.getByRole("button", { name: /^Intravenous/ })).toContainText("1");
  await expect(page.getByRole("button", { name: /^Route/ })).toHaveCount(0);
  const rest = page.getByRole("button", { name: "Show 13 unused" });
  await expect(rest).toHaveAttribute("aria-expanded", "false");
  expect((await axe(page).analyze()).violations).toEqual([]);

  await rest.focus();
  await page.keyboard.press("Enter");
  await expect(rest).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: /^Route/ })).toHaveCount(12);
  await expect(chip(page, "Intramuscular")).toHaveAccessibleName("Intramuscular, none");
  expect((await axe(page).analyze()).violations).toEqual([]);

  await rest.click();
  await page.getByRole("searchbox", { name: "Search categories" }).fill("io");
  await expect(chip(page, "Route 0")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Route/ })).toHaveCount(1);
  await chip(page, "Route 0").click();
  await page.getByRole("searchbox", { name: "Search categories" }).fill("");
  await expect(chip(page, "Route 0")).toHaveAttribute("aria-pressed", "true");
  expect((await axe(page).analyze()).violations).toEqual([]);
});
