import {
  apiPrefix as api,
  Identifier_Scheme,
  type PaperSigned,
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

const paper: PaperSigned = {
  id: "p1",
  recorded: "2026-01-01T00:00:00Z",
  content: { topicId: "t1", publicationId: "pub1" },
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
  published: "2021 Mar 4",
  abstract: "Sleep helps memory.",
  authors: [],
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

test("the extraction page shows the publication's title and says run results are not available yet", async ({
  page,
}) => {
  await stubPaper(page);
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ error: "not implemented", code: "unimplemented" }, 501)),
  );
  await page.goto("/topics/t1/topic-review/results/p1");
  await expect(
    page.getByRole("heading", { name: "Sleep and memory" }),
  ).toBeVisible();
  await expect(page.getByText("Run results are not available yet.")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a successful empty run list needs no retry", async ({ page }) => {
  await stubPaper(page);
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [] })));
  await page.goto("/topics/t1/topic-review/results/p1");
  await expect(page.getByText("No run yet")).toBeVisible();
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
          { id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [] },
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
    { id: "r1", recorded: "2026-11-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [] },
    { id: "r2", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-2", papers: [], frames: [] },
    { id: "r0", recorded: "2026-10-01T00:00:00Z", topicId: "t1", name: "archive/2026-10/load", papers: [], frames: [] },
  ];
  const summary = (paperId: string) => ({ id: `res-${paperId}`, paperId, schemaVersion: "s1", rows: 0 });
  const results: Record<string, string[]> = { r1: ["p1"], r2: ["p1", "p2"] };
  const second: Publication = { ...publication, id: "pub2", title: `Dreams and recall: ${"a title longer than any viewport ".repeat(12)}` };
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
          { ...paper, id: "p2", content: { topicId: "t1", publicationId: "pub2" }, publication: second },
        ],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/paper/p2`, (route) =>
    route.fulfill(json({ ...paper, id: "p2", content: { topicId: "t1", publicationId: "pub2" } })),
  );
  await page.route(`**${api}/publication/pub2`, (route) => route.fulfill(json(second)));

  await page.goto("/topics/t1/topic-review/schema");
  await page.getByRole("link", { name: "Results" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/results$/);
  await expect(page.getByRole("link", { name: "Dreams and recall" })).toBeVisible();
  await expect(page.getByText("Search papers by title.")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search papers by title" })).toBeVisible();
  // One column leaves the Columns menu nothing to choose.
  await expect(page.getByRole("button", { name: "Columns" })).toHaveCount(0);
  // The flow nav's steps fade to their new state, and axe reads a colour mid-fade.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  expect((await axe(page).analyze()).violations).toEqual([]);

  const titles = page.getByRole("grid", { name: "Papers with results" }).getByRole("link");
  await expect(titles).toHaveText(["Sleep and memory", /^Dreams and recall/]);
  await page.getByRole("columnheader", { name: "Title" }).click();
  await expect(titles).toHaveText([/^Dreams and recall/, "Sleep and memory"]);
  await expect(page).toHaveURL(/\?sort=ascending$/);

  // A paper's Previous and Next follow the order the index shows.
  await page.getByRole("link", { name: "Dreams and recall" }).click();
  await expect(page.getByRole("heading", { name: "Dreams and recall", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Next: Sleep and memory" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Previous/ })).toHaveCount(0);
  await page.getByRole("link", { name: "All papers with results" }).click();
  await expect(page).toHaveURL(/\?sort=ascending$/);
  await page.getByRole("columnheader", { name: "Title" }).click();
  await expect(titles).toHaveText(["Sleep and memory", /^Dreams and recall/]);
  await expect(page).toHaveURL(/\?sort=descending$/);

  await page.getByRole("link", { name: "Dreams and recall" }).click();
  await expect(page.getByRole("heading", { name: "Dreams and recall", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Results", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Previous: Sleep and memory" }).click();
  await expect(page.getByRole("heading", { name: "Sleep and memory", level: 1 })).toBeVisible();
  const next = page.getByRole("link", { name: "Next: Dreams and recall" });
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
  await expect(page.getByRole("link", { name: "Next: Dreams and recall" })).toHaveCount(0);
  await page.getByRole("link", { name: "All papers with results" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/results\?run=r1&sort=descending$/);
  await expect(page.getByRole("link", { name: "Dreams and recall" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sleep and memory" })).toBeVisible();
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
    route.fulfill(json({ items: [{ id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [] }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) =>
    route.fulfill(json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "s1", rows: 0 }] })),
  );
  // The Schema page, where the Extraction link lands, reads each result in full to tally the forms it reports.
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) =>
    route.fulfill(json({ id: "res1", paperId: "p1", evidence: [], rows: [] })),
  );
  await page.route(new RegExp(`${api}/topic/t1/(prop|vote|member)(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/protocol`, (route) => route.fulfill({ status: 404, body: "" }));
}

test("the flow nav's Extraction link lands on Schema, not Results", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-dashboard");
  await page.getByRole("navigation", { name: "Topic stages" }).getByRole("link", { name: "Extraction" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/schema$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Schema"]);
});

test("Extraction's old addresses redirect, keeping the query", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-extraction?run=r1");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/schema\?run=r1$/);
  await page.goto("/topics/t1/topic-extraction/p1?run=r1&sort=descending");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/results\/p1\?run=r1&sort=descending$/);
});
