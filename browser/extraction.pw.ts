import {
  apiPrefix as api,
  Identifier_Scheme,
  type Paper,
  type Publication,
} from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

test.use({
  signedIn: true,
  tolerated: [
    `${api}/topic/t1/paper/missing`,
    `${api}/topic/t1/run`,
    `${api}/topic/t1/protocol`,
  ],
});

const paper: Paper = {
  id: "p1",
  recorded: "2026-01-01T00:00:00Z",
  topicId: "t1", publicationId: "pub1", authorId: "u1",
};
const publication: Publication = {
  id: "pub1",
  recorded: "2026-01-01T00:00:00Z",
  identifiers: [
    { scheme: Identifier_Scheme.Doi, value: "10.1000/xyz" },
    { scheme: Identifier_Scheme.Pmid, value: "12345" },
  ],
  title: "Sleep and memory",
  journal: "Journal of Sleep",
  published: { year: "2021", month: "Mar", day: "4", season: "", medlineDate: "" },
  abstract: "Sleep helps memory.",
  authors: [{ family: "Smith", given: "Ada", literal: "", orcid: "" }],
};

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

const stubPaper = async (page: Page) => {
  await page.route(`**${api}/topic/t1/paper/p1`, (route) =>
    route.fulfill(json(paper)),
  );
  await page.route(`**${api}/publication/pub1`, (route) =>
    route.fulfill(json(publication)),
  );
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [{ ...paper, publication }] })),
  );
  await page.route(`**${api}/publication/*/file`, (route) => route.fulfill(json({ items: [] })));
};

test("the extraction page names the paper and says run results are not available yet", async ({
  page,
}) => {
  await stubPaper(page);
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ error: "not implemented", code: "unimplemented" }, 501)),
  );
  await page.goto("/topics/t1/topic-review/results/p1");
  await expect(
    page.getByRole("heading", { name: /2021\sSmith/ }),
  ).toBeVisible();
  await expect(page.getByText("Run results are not available yet.")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a successful empty run list needs no retry", async ({ page }) => {
  await stubPaper(page);
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [] })));
  await page.goto("/topics/t1/topic-review/results/p1");
  await expect(page.getByText("No run yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("a missing paper says so", async ({ page }) => {
  await page.route(`**${api}/topic/t1/paper/missing`, (route) =>
    route.fulfill({
      status: 404,
      contentType: "text/plain",
      body: "not found",
    }),
  );
  await page.goto("/topics/t1/topic-review/results/missing");
  await expect(page.getByText("This topic has no such paper.")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("the extraction page shows a run's rows and its review set", async ({ page }) => {
  await stubPaper(page);
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(
      json({
        items: [
          { id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [], seal: {} },
        ],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) =>
    route.fulfill(
      json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "s1", rows: 1 }] }),
    ),
  );
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) =>
    route.fulfill(
      json({
        id: "res1",
        paperId: "p1",
        evidence: [{ key: "a1", kind: "Quote", ref: "", at: "Methods", text: "We enrolled 120 adults." }],
        rows: [
          {
            entity: "Study",
            key: "s1",
            parentKey: "",
            cells: [{ field: "Sample size", values: [{ kind: "Number", number: "120" }], evidenceKeys: ["a1"] }],
          },
        ],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/run/r1/review-set`, (route) =>
    route.fulfill(
      json({
        items: [
          {
            id: "rs1",
            paperId: "p1",
            reviewItems: [
              { key: "k1", kind: "value", selected: true, mandatory: true, seconds: 0, summary: "Sample size is 120", evidenceKeys: [], covers: [] },
            ],
          },
        ],
      }),
    ),
  );
  await page.goto("/topics/t1/topic-review/results/p1");
  await expect(page.getByRole("heading", { name: "Study" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Review set", exact: true })).toBeVisible();
  await expect(page.getByText("Sample size is 120")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Run-wide review set" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("Extraction's Results tab lists every paper with results, and each paper's page moves between them", async ({ page }) => {
  const runs = [
    { id: "r1", recorded: "2026-11-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [], seal: {} },
    { id: "r2", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-2", papers: [], frames: [], seal: {} },
    { id: "r0", recorded: "2026-10-01T00:00:00Z", topicId: "t1", name: "archive/2026-10/load", papers: [], frames: [], seal: {} },
  ];
  const summary = (paperId: string) => ({ id: `res-${paperId}`, paperId, schemaVersion: "s1", rows: 0 });
  const results: Record<string, string[]> = { r1: ["p1"], r2: ["p1", "p2"] };
  const second: Publication = { ...publication, id: "pub2", published: { year: "2020", month: "Jan", day: "1", season: "", medlineDate: "" }, authors: [{ family: "Jones", given: "Bo", literal: "", orcid: "" }], title: `Dreams and recall: ${"a title longer than any viewport ".repeat(12)}` };
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: runs })));
  await page.route(`**${api}/topic/t1/run/*/result*`, (route) => {
    const url = new URL(route.request().url());
    const runId = url.pathname.split("/").at(-2)!;
    const only = url.searchParams.get("paperId");
    return route.fulfill(json({ items: results[runId].filter((p) => !only || p === only).map(summary) }));
  });
  await page.route(`**${api}/topic/t1/run/*/result/*`, (route) =>
    route.fulfill(json({ id: "res", paperId: "p2", evidence: [], rows: [] })),
  );
  const setReads: string[] = [];
  await page.route(`**${api}/topic/t1/run/*/review-set`, (route) => {
    setReads.push(new URL(route.request().url()).pathname);
    return route.fulfill(json({ items: [] }));
  });
  // The Schema page reads the run's vocabularies.
  await page.route(`**${api}/topic/t1/run/*/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await stubPaper(page);
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(
      json({
        items: [
          { ...paper, publication },
          { ...paper, id: "p2", topicId: "t1", publicationId: "pub2", authorId: "u1", publication: second },
        ],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/paper/p2`, (route) =>
    route.fulfill(json({ ...paper, id: "p2", topicId: "t1", publicationId: "pub2", authorId: "u1" })),
  );
  await page.route(`**${api}/publication/pub2`, (route) => route.fulfill(json(second)));

  await page.goto("/topics/t1/topic-review/schema");
  await page.getByRole("link", { name: "Results" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/results$/);
  await expect(page.getByRole("link", { name: /2020\sJones/ })).toBeVisible();
  await expect(page.getByText("Search papers by name.")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search papers by name" })).toBeVisible();
  // One column leaves the Columns menu nothing to choose.
  await expect(page.getByRole("button", { name: "Columns" })).toHaveCount(0);
  // The flow nav's steps fade to their new state, and axe reads a colour mid-fade.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  expect((await axe(page).analyze()).violations).toEqual([]);

  const names = page.getByRole("grid", { name: "Papers with results" }).getByRole("link");
  await expect(names).toHaveText([/2021\sSmith/, /2020\sJones/]);
  await page.getByRole("columnheader", { name: "Paper" }).click();
  await expect(names).toHaveText([/2020\sJones/, /2021\sSmith/]);
  await expect(page).toHaveURL(/\?sort=ascending$/);

  // A paper's Previous and Next follow the order the index shows.
  await page.getByRole("link", { name: /2020\sJones/ }).click();
  await expect(page.getByRole("heading", { name: /2020\sJones/, level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Next: 2021\sSmith/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Previous/ })).toHaveCount(0);
  await page.getByRole("link", { name: "All papers with results" }).click();
  await expect(page).toHaveURL(/\?sort=ascending$/);
  await page.getByRole("columnheader", { name: "Paper" }).click();
  await expect(names).toHaveText([/2021\sSmith/, /2020\sJones/]);
  await expect(page).toHaveURL(/\?sort=descending$/);

  await page.getByRole("link", { name: /2020\sJones/ }).click();
  await expect(page.getByRole("heading", { name: /2020\sJones/, level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Results", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: /^Previous: 2021\sSmith/ }).click();
  await expect(page.getByRole("heading", { name: /2021\sSmith/, level: 1 })).toBeVisible();
  const next = page.getByRole("link", { name: /^Next: 2020\sJones/ });
  await expect(next).toBeVisible();
  const box = (await next.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(setReads).toEqual([`${api}/topic/t1/run/r2/review-set`]);
  const picker = page.getByLabel("Run", { exact: true });
  // Each option is its run's name, then the day it was recorded.
  const named = (texts: string[]) => texts.map((t) => t.split(", ")[0]);
  expect(named(await picker.locator("option").allTextContents())).toEqual(["run-2", "run-1", "archive/2026-10/load"]);
  expect(named(await picker.locator('optgroup[label="Earlier loads"] option').allTextContents())).toEqual(["archive/2026-10/load"]);

  await page.getByLabel("Run", { exact: true }).selectOption("r1");
  await expect(page).toHaveURL(/\?run=r1&sort=descending$/);
  await expect(page.getByRole("link", { name: /^Next: 2020\sJones/ })).toHaveCount(0);
  await page.getByRole("link", { name: "All papers with results" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/results\?run=r1&sort=descending$/);
  await expect(page.getByRole("link", { name: /2020\sJones/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /2021\sSmith/ })).toBeVisible();
});

test("Extraction's section nav has no Results tab for a topic without runs", async ({ page }) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [] })));
  await page.goto("/topics/t1/topic-review/schema");
  await expect(page.getByRole("link", { name: "Schema" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Results" })).toHaveCount(0);
});

/** Serves the one run with one result that the dashboard, Schema and Results read. */
async function stubRun(page: Page) {
  await stubPaper(page);
  // The dashboard's extraction card reads the run's parts, which this spec leaves empty.
  await page.route(`**${api}/topic/t1/run/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: [{ id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [], seal: {} }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) =>
    route.fulfill(json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "s1", rows: 0 }] })),
  );
  // The Schema page reads each result in full to tally the forms it reports.
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) =>
    route.fulfill(json({ id: "res1", paperId: "p1", evidence: [], rows: [] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/approved-run`, (route) =>
    route.fulfill(json({ topicId: "t1", runId: "r1", revision: 1, userId: "u1", removed: [] })),
  );
  await page.route(new RegExp(`${api}/topic/t1/(prop|vote|member)(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/protocol`, (route) => route.fulfill({ status: 404, body: "" }));
}

test("the flow nav's Extraction link opens Review, with Results second among the tabs", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-dashboard");
  await page.getByRole("navigation", { name: "Topic stages" }).getByRole("link", { name: "Extraction" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review$/);
  const tabs = page.getByRole("navigation", { name: "Review sections" }).getByRole("link");
  await expect(tabs).toHaveText(["Review", "Results", "Data", "Schema"]);
  await expect(tabs.first()).toHaveAttribute("aria-current", "page");
});

test("Extraction's old addresses redirect, keeping the query", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-extraction?run=r1");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/schema\?run=r1$/);
  await page.goto("/topics/t1/topic-extraction/p1?run=r1&sort=descending");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/results\/p1\?run=r1&sort=descending$/);
});

test("the results index of a lone unsealed run says no run is sealed and lists the run", async ({ page }) => {
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: [{ id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "still-writing", papers: [], frames: [] }] })),
  );
  await page.goto("/topics/t1/topic-review/results");
  await expect(page.getByText("No sealed run yet.")).toBeVisible();
  await expect(page.getByLabel("Run").getByRole("option", { name: /still-writing/ })).toHaveCount(1);
});

test("the results index of an unknown run offers the newest sealed run, keeping the order", async ({ page }) => {
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: [{ id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [], seal: {} }] })),
  );
  await page.goto("/topics/t1/topic-review/results?run=gone&sort=ascending");
  await expect(page.getByText("Unknown run.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Show the newest sealed run" })).toHaveAttribute("href", "/topics/t1/topic-review/results?sort=ascending");
});
