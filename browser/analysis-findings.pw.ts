import { apiPrefix as api, type Paper, type PublicationFile } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { axe, expect, test } from "./app";
import { pdfSaying } from "./pdf";

test.use({ signedIn: true });

const pdf = pdfSaying("Odds ratio 1.4 in the treated arm.");
const sha256 = createHash("sha256").update(pdf).digest("hex");

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

// The page's other sections read these; each is empty here.
test.beforeEach(async ({ page }) => {
  for (const path of ["paper", "prop*", "question", "member", "vote"])
    await page.route(`**${api}/topic/t1/${path}`, (route) => route.fulfill(json({ items: [] })));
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
      name: "arm",
      parent: "",
      key: [],
      fields: [
        { name: "odds_ratio", type: "number" },
        { name: "ci", type: "quantity" },
      ],
    },
  ],
};

const range = (lower: string, upper: string) => ({
  kind: "Quantity",
  quantity: { asPrinted: `${lower}-${upper}`, scale: "", value: "", lower: { asPrinted: lower, value: lower }, upper: { asPrinted: upper, value: upper } },
});

const result = (id: string, paperId: string, or: string, lower: string, upper: string) => ({
  id,
  paperId,
  schemaVersion: "s1",
  evidence: [{ key: `${id}-e`, kind: "Quote", ref: "", at: "Results", text: "Odds ratio 1.4 in the treated arm." }],
  rows: [
    {
      entity: "arm",
      key: `${id}-row`,
      parentKey: "",
      cells: [
        { field: "odds_ratio", values: [{ kind: "Number", number: or }], evidenceKeys: [`${id}-e`] },
        { field: "ci", values: [range(lower, upper)], evidenceKeys: [] },
      ],
    },
  ],
});

/** Two runs: the later unfinished, the earlier finished over two papers, one of whose odds ratios an unjudged conflict covers. */
async function serveRuns(page: Page) {
  const runs = [
    { id: "r1", recorded: "2026-12-01T09:30:00Z", name: "finished-run", papers: [{ paperId: "p1", publicationFileId: "f1" }, { paperId: "p2" }], frames: [frame] },
    { id: "r2", recorded: "2026-12-02T09:30:00Z", name: "unfinished-run", papers: [], frames: [frame] },
  ];
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: runs })));
  await page.route(`**${api}/topic/t1/run/r2/review-set*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/r1/review-set*`, (route) =>
    route.fulfill(
      json({
        items: [
          { id: "rs", paperId: "", reviewItems: [{ key: "c1", kind: "conflict", summary: "", evidenceKeys: [], covers: [{ rowKey: "res2-row", field: "odds_ratio" }] }] },
        ],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) =>
    route.fulfill(
      json({
        items: [
          { id: "res1", paperId: "p1", schemaVersion: "s1", rows: 1 },
          { id: "res2", paperId: "p2", schemaVersion: "s1", rows: 1 },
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

const picked = "/topics/t1/topic-analysis?entity=arm&estimate=odds_ratio&lower=ci&upper=ci";

test("the analysis page plots the latest finished run's agreed effects, and says why a paper is left out", async ({ page }) => {
  await serveRuns(page);
  await page.goto(picked);

  await expect(page.getByText("From run finished-run, recorded")).toBeVisible();
  await expect(page.getByLabel("Entity")).toHaveValue("arm");
  await expect(page.getByLabel("Estimate")).toHaveValue("odds_ratio");
  await expect(page.getByLabel("Scale")).toHaveValue("log");
  expect(new URL(page.url()).searchParams.has("scale")).toBe(false);
  await expect(page.getByRole("img", { name: /^2021\sAlpha: odds_ratio 1\.40, interval 1\.10 to 1\.80$/ })).toBeVisible();
  await expect(
    page.getByText(/^2021\sBeta: The extractors disagree on its odds_ratio, and no member has settled it\.$/),
  ).toBeVisible();
  await page.getByText("Show the data as a table").click();
  await expect(page.getByRole("table").getByRole("row", { name: /^2021\sAlpha 1\.40 1\.10 to 1\.80$/ })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a picked field travels in the URL", async ({ page }) => {
  await serveRuns(page);
  await page.goto("/topics/t1/topic-analysis");
  await expect(page.getByText("The run does not say which fields hold an effect.")).toBeVisible();
  await page.getByLabel("Entity").selectOption("arm");
  await expect(page).toHaveURL(/entity=arm/);
  await page.getByLabel("Estimate").selectOption("odds_ratio");
  await expect(page).toHaveURL(/estimate=odds_ratio/);
});

test("a finding opens its passage, and the paper's PDF beside it", async ({ page }) => {
  await serveRuns(page);
  const fileLists: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/publication/pub-p1/file")) fileLists.push(request.url());
  });
  await page.goto("/topics/t1/topic-analysis");
  const alpha = page.getByRole("region", { name: /2021\sAlpha/ });
  await expect(alpha.getByRole("button", { name: "Show its findings" })).toBeVisible();
  expect(fileLists).toEqual([]);
  await alpha.getByRole("button", { name: "Show its findings" }).click();
  await alpha.getByRole("button", { name: /1\.4/ }).click();
  const note = page.getByRole("dialog");
  await expect(note).toBeVisible();
  await note.getByRole("button", { name: "Open the paper here" }).click();
  await expect(page.getByRole("region", { name: "Page 1" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

for (const width of [375, 768, 1280])
  test(`at ${width}px the page does not scroll sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serveRuns(page);
    await page.goto(picked);
    await expect(page.getByText("From run finished-run, recorded")).toBeVisible();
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

test("a topic with no finished run shows its empty state", async ({ page }) => {
  await page.goto("/topics/t1/topic-analysis");
  await expect(page.getByText("Results across the papers appear here once a run over them finishes.")).toBeVisible();
});
