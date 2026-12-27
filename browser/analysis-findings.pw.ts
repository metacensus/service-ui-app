import { apiPrefix as api, type Paper, type PublicationFile } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { axe, expect, test } from "./app";
import { pdfSaying } from "./pdf";

test.use({ signedIn: true });

const pdf = pdfSaying("The count was 1.4 in the sample.");
const sha256 = createHash("sha256").update(pdf).digest("hex");

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

// The page's other sections read these; each is empty here.
test.beforeEach(async ({ page }) => {
  for (const path of ["paper", "prop*", "member", "vote"])
    await page.route(`**${api}/topic/t1/${path}`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded: "2026-01-01T00:00:00Z", content: { name: "Test User", email: "test@example.com", country: "US" } }))
  );
  await page.route(`**${api}/methodology/*`, (route) => route.fulfill(json({ id: "m1", recorded: "2026-01-01T00:00:00Z", content: { name: "Method", criteria: [] } })));
  // Analysis shows the findings once the topic has an evidence question.
  await page.route(`**${api}/topic/t1/question`, (route) =>
    route.fulfill(json({ items: [{ id: "q1", topicId: "t1", methodologyId: "m1", text: "Is it stated?", category: "Alpha", paperIds: [], holders: [] }] }))
  );
});

const paper = (id: string, family: string): Paper => ({
  id,
  recorded: "2026-01-01T00:00:00Z",
  topicId: "t1", publicationId: `pub-${id}`, authorId: "u1",
  publication: { id: `pub-${id}`, recorded: "2026-01-01T00:00:00Z", identifiers: [], title: `${family} trial`, journal: "", published: { year: "2021", month: "", day: "", season: "", medlineDate: "" }, abstract: "", authors: [{ family, given: "A", literal: "", orcid: "" }] },
});

const file: PublicationFile = {
  id: "f1",
  recorded: "2026-01-02T00:00:00Z",
  authorId: "u1",
  publicationVersionId: "v1", sha256, name: "f1.pdf",
};

const frame = {
  version: "s1",
  sha256: "",
  entities: [
    {
      name: "crate",
      parent: "",
      key: ["tag"],
      fields: ["tag", "count", "span", "f1", "f2", "f3", "f4", "f5"].map((name) => ({ name, type: name === "count" ? "number" : name === "span" ? "quantity" : "string" })),
    },
    {
      name: "glass_jar",
      parent: "crate",
      key: [],
      fields: [
        { name: "shade", type: "string" },
        { name: "net_weight", type: "string" },
        { name: "glass_jar.weight", type: "string" },
        { name: "weight", type: "string" },
      ],
    },
  ],
};

const range = (lower: string, upper: string) => ({
  kind: "Quantity",
  quantity: { asPrinted: `${lower}-${upper}`, scale: "", value: "", lower: { asPrinted: lower, value: lower }, upper: { asPrinted: upper, value: upper } },
});

const result = (id: string, paperId: string, count: string, lower: string, upper: string) => ({
  id,
  paperId,
  schemaVersion: "s1",
  evidence: [{ key: `${id}-e`, kind: "Quote", ref: "", at: "Results", text: "The count was 1.4 in the sample." }],
  rows: [
    {
      entity: "crate",
      key: `${id}-row`,
      parentKey: "",
      cells: [
        { field: "tag", values: [{ kind: "Text", text: `T-${id}` }], evidenceKeys: [] },
        { field: "count", values: [{ kind: "Number", number: count }], evidenceKeys: [`${id}-e`] },
        { field: "span", values: [range(lower, upper)], evidenceKeys: [] },
        ...["f1", "f2", "f3", "f4", "f5"].map((field) => ({ field, values: [{ kind: "Text", text: `${field}_of_a_row_too_wide_to_wrap` }], evidenceKeys: [] })),
      ],
    },
    ...[["pale", "12"], ["dark", "15"]].map(([shade, weight], i) => ({
      entity: "glass_jar",
      key: `${id}-jar${i}`,
      parentKey: `${id}-row`,
      cells: [
        { field: "shade", values: [{ kind: "Text", text: shade }], evidenceKeys: [] },
        { field: "net_weight", values: [{ kind: "Text", text: weight }], evidenceKeys: [] },
        { field: "glass_jar.weight", values: [{ kind: "Text", text: `${weight}-dotted` }], evidenceKeys: [] },
        { field: "weight", values: [{ kind: "Text", text: `${weight}-plain` }], evidenceKeys: [] },
      ],
    })),
  ],
});

async function serveRuns(page: Page) {
  const runs = [
    { id: "r1", recorded: "2026-12-02T09:30:00Z", name: "newest-run", papers: [{ paperId: "p1", publicationFileId: "f1" }, { paperId: "p2" }], frames: [frame], seal: {} },
    { id: "r2", recorded: "2026-12-01T09:30:00Z", name: "earlier-run", papers: [], frames: [frame], seal: {} },
  ];
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: runs })));
  for (const path of ["review-set*", "result*", "judgment*"])
    await page.route(`**${api}/topic/t1/run/r2/${path}`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/r1/review-set*`, (route) =>
    route.fulfill(
      json({
        items: [
          { id: "rs", paperId: "", reviewItems: [{ key: "c1", kind: "conflict", summary: "", evidenceKeys: [], covers: [{ rowKey: "res2-row", field: "count" }] }] },
        ],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) =>
    route.fulfill(
      json({
        items: [
          { id: "res1", paperId: "p1", schemaVersion: "s1", rows: 3 },
          { id: "res2", paperId: "p2", schemaVersion: "s1", rows: 3 },
        ],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) => route.fulfill(json(result("res1", "p1", "1.4", "1.1", "1.8"))));
  await page.route(`**${api}/topic/t1/run/r1/result/res2`, (route) => route.fulfill(json(result("res2", "p2", "0.7", "0.5", "0.9"))));
  await page.route(`**${api}/topic/t1/run/r1/judgment*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [paper("p1", "Alpha"), paper("p2", "Beta")] })),
  );
  await page.route(`**${api}/publication/pub-p1/file`, (route) => route.fulfill(json({ items: [file] })));
  await page.route(`**${api}/publication/pub-p2/file`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/publication/pub-p1/file/f1`, (route) => route.fulfill({ contentType: "application/pdf", body: pdf }));
}

const picked = "/topics/t1/topic-analysis?entity=crate&estimate=count&lower=span&upper=span";

test("the analysis page plots the newest run's agreed effects, and says why a paper is left out", async ({ page }) => {
  await serveRuns(page);
  await page.goto(picked);

  await expect(page.getByText(/^From run newest-run, Dec \d+, 2026/)).toBeVisible();
  await expect(page.getByLabel("Entity")).toHaveValue("crate");
  await expect(page.getByLabel("Estimate")).toHaveValue("count");
  await expect(page.getByLabel("Scale")).toHaveValue("log");
  expect(new URL(page.url()).searchParams.has("scale")).toBe(false);
  await expect(page.getByRole("img", { name: /^2021\sAlpha: count 1\.40, interval 1\.10 to 1\.80$/ })).toBeVisible();
  await expect(
    page.getByText(/^2021\sBeta: The extractors disagree on its count, and no member has settled it\.$/),
  ).toBeVisible();
  await page.getByText("Show the data as a table").click();
  await expect(page.getByRole("table").getByRole("row", { name: /^2021\sAlpha 1\.40 1\.10 to 1\.80$/ })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a picked field travels in the URL", async ({ page }) => {
  await serveRuns(page);
  await page.goto("/topics/t1/topic-analysis");
  await expect(page.getByText("The run does not say which fields hold an effect.")).toBeVisible();
  await page.getByLabel("Entity").selectOption("crate");
  await expect(page).toHaveURL(/entity=crate/);
  await page.getByLabel("Estimate").selectOption("count");
  await expect(page).toHaveURL(/estimate=count/);
});

const alphaToggle = (page: Page) => page.getByRole("button", { name: /^Show findings for 2021\sAlpha$/ });

test("a paper's findings open in a band, its file read once it opens, and a finding opens its passage and the PDF beside it", async ({ page }) => {
  await serveRuns(page);
  const fileLists: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/publication/pub-p1/file")) fileLists.push(request.url());
  });
  await page.goto("/topics/t1/topic-analysis");
  await expect(alphaToggle(page)).toBeVisible();
  expect(fileLists).toEqual([]);
  await alphaToggle(page).click();
  await expect(page).toHaveURL(/found=p1/);
  const crate = page.getByRole("grid", { name: /^crate in 2021\sAlpha$/ });
  await expect(crate).toBeVisible();
  const jar = page.getByRole("grid", { name: /^glass jar in 2021\sAlpha$/ });
  await expect(jar).toBeVisible();
  await expect(jar.getByRole("columnheader", { name: "net weight" })).toBeVisible();
  expect(fileLists).toHaveLength(1);
  await crate.getByRole("button", { name: /1\.4/ }).click();
  const note = page.getByRole("dialog");
  await expect(note).toBeVisible();
  await note.getByRole("button", { name: "Open the paper here" }).click();
  await expect(page.getByRole("region", { name: "Page 1" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a field keeping its whole name has its own column, and each header sits over its own cells", async ({ page }) => {
  await serveRuns(page);
  await page.goto("/topics/t1/topic-analysis?found=p1");
  const jar = page.getByRole("grid", { name: /^glass jar in 2021\sAlpha$/ });
  await expect(jar).toBeVisible();
  const columns = await jar.evaluate((el) => {
    const headers = [...el.querySelectorAll('[role="columnheader"]')].map((h) => h.textContent?.trim());
    const cells = [...el.querySelectorAll('[role="row"]')]
      .find((row) => row.querySelector('[role="gridcell"]'))!
      .querySelectorAll('[role="gridcell"], [role="rowheader"]');
    return headers.map((header, i) => [header, cells[i]?.textContent?.trim()]);
  });
  expect(columns).toContainEqual(["weight", "12-plain"]);
  expect(columns).toContainEqual(["glass jar.weight", "12-dotted"]);
  expect(columns).toContainEqual(["net weight", "12"]);
});

test("an open band survives a reload, and its Data link carries the paper and the run", async ({ page }) => {
  await serveRuns(page);
  await page.goto("/topics/t1/topic-analysis?found=p1");
  await expect(page.getByRole("grid", { name: /^crate in 2021\sAlpha$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("grid", { name: /^crate in 2021\sAlpha$/ })).toBeVisible();
  const data = page.getByRole("link", { name: /^Open 2021\sAlpha in Data$/ });
  await expect(data).toHaveAttribute("href", /\/topic-review\/data\?mode=table&open=p1&paper=p1&run=r1$/);
});

test("arrow keys move within an entity table, not the paper table", async ({ page }) => {
  await serveRuns(page);
  await page.goto("/topics/t1/topic-analysis?found=p1");
  const jar = page.getByRole("grid", { name: /^glass jar in 2021\sAlpha$/ });
  await jar.getByRole("gridcell").first().click({ position: { x: 2, y: 2 } });
  const inJar = () => jar.evaluate((el) => el.contains(document.activeElement));
  await page.keyboard.press("ArrowDown");
  expect(await inJar()).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.closest("tr")?.textContent)).toContain("dark");
  await page.keyboard.press("ArrowRight");
  expect(await inJar()).toBe(true);
});

test("at 375px an open band scrolls inside itself", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await serveRuns(page);
  await page.goto("/topics/t1/topic-analysis?found=p1");
  const crate = page.getByRole("grid", { name: /^crate in 2021\sAlpha$/ });
  await expect(crate).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await crate.evaluate((el) => { const box = el.closest(".mc-data-table-scroll")!; return box.scrollWidth > box.clientWidth; })).toBe(true);
  const controls = await page.locator('button[aria-controls="findings-p1"]').first().getAttribute("aria-controls");
  expect(await crate.evaluate((el, id) => document.getElementById(id!)?.contains(el), controls)).toBe(true);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

for (const width of [375, 768, 1280])
  test(`at ${width}px the page does not scroll sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serveRuns(page);
    await page.goto(picked);
    await expect(page.getByText(/^From run newest-run, Dec \d+, 2026/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

test.describe("when the run routes refuse", () => {
  test.use({ tolerated: [`${api}/topic/t1/run`] });

  test("a 501 shows as a notice", async ({ page }) => {
    await page.route(`**${api}/topic/t1/run`, (route) =>
      route.fulfill(json({ error: "not implemented", code: "unimplemented" }, 501)),
    );
    await page.goto("/topics/t1/topic-analysis");
    await expect(page.getByText("Run results are not available yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  });
});

test("the run the address names is the one the page reads", async ({ page }) => {
  await serveRuns(page);
  await page.goto("/topics/t1/topic-analysis?run=r2");
  await expect(page.getByText(/^From run earlier-run, Dec \d+, 2026/)).toBeVisible();
});

test("the stage bar carries the named run to Extraction and back, and no other run's review sets are read", async ({ page }) => {
  await serveRuns(page);
  const read: string[] = [];
  page.on("request", (request) => {
    const id = /\/run\/(r\d)\/review-set/.exec(request.url())?.[1];
    if (id) read.push(id);
  });
  await page.goto("/topics/t1/topic-analysis?run=r2");
  const stages = page.getByRole("navigation", { name: "Topic stages" });
  await expect(stages.getByRole("link", { name: "Extraction" })).toHaveAttribute("href", /\?run=r2$/);
  await expect(stages.getByRole("link", { name: "Analysis" })).toHaveAttribute("href", /\?run=r2$/);
  await expect(page.getByText(/^From run earlier-run, Dec \d+, 2026/)).toBeVisible();
  expect(new Set(read)).toEqual(new Set(["r2"]));
});

test("a topic with no finished run shows its empty state", async ({ page }) => {
  await page.goto("/topics/t1/topic-analysis");
  await expect(page.getByText("No run yet.")).toBeVisible();
});
