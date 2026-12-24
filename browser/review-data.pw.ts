import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";
import { pdfSaying } from "./pdf";
import { groupFrame } from "./groupFrame";

const notice = (page: Page) => page.getByText("The run did not record which file it read");

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

const run = { id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [{ paperId: "p1", publicationFileId: "f1", inputSha256: "" }], frames: [groupFrame([{ name: "n_events" }])], seal: {} };
const summary = { id: "res1", paperId: "p1", schemaVersion: "s1", rows: 2 };
const result = {
  id: "res1",
  topicId: "t1",
  runId: "r1",
  paperId: "p1",
  schemaVersion: "s1",
  evidence: [{ key: "e1", kind: "Quote", ref: "", at: "Results", text: "Twelve of forty had the outcome." }],
  rows: [
    { entity: "group", key: "g1", parentKey: "", cells: [{ field: "outcome_id", values: [{ kind: "Text", text: "outcome-a" }], evidenceKeys: ["e1"] }] },
    { entity: "finding", key: "f1", parentKey: "g1", cells: [{ field: "n_events", values: [{ kind: "Number", number: "12" }], evidenceKeys: ["e1"] }] },
  ],
};

/** A run that names no file for its paper, whose publication lists one. */
const unread = { ...run, papers: [{ paperId: "p1", publicationFileId: "", inputSha256: "" }] };

/** Stubs the run's reads, and returns the Authorization each read of its paper's file bore. */
const stubRun = async (page: Page, served = run): Promise<string[]> => {
  const authorization: string[] = [];
  await page.route(`**${api}/publication/pub1/file`, (route) =>
    route.fulfill(json({ items: [{ id: "f1", recorded: "2026-12-01T00:00:00Z", authorId: "u1", publicationVersionId: "v1", sha256: "", name: "synthetic.pdf" }] })),
  );
  await page.route(`**${api}/publication/pub1/file/f1`, (route) => {
    authorization.push(route.request().headers().authorization ?? "");
    return route.fulfill({ contentType: "application/pdf", body: pdfSaying("A synthetic page.") });
  });
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [served] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) => route.fulfill(json({ items: [summary] })));
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  // A cell's review state reads the run's review sets.
  await page.route(`**${api}/topic/t1/run/r1/review-set*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [{ id: "p1", topicId: "t1", publicationId: "pub1", authorId: "u1", publication: { id: "pub1", title: "A synthetic paper", published: { year: "", month: "", day: "", season: "", medlineDate: "" }, authors: [] } }] })),
  );
  return authorization;
};

test("Data's table lists the run's papers from the API and opens a paper's findings", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await expect(page.getByText("No extraction yet")).toHaveCount(0);
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
  await page.getByText("outcome-a").click();
  await expect(page.getByText("Twelve of forty had the outcome.").first()).toBeVisible();
});

test("a finding's evidence opens its paper's PDF, read with the session's token", async ({ page }) => {
  const authorization = await stubRun(page);
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
  await page.getByText("outcome-a").click();
  await expect(page.getByText("A synthetic page.").first()).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(authorization[0]).toMatch(/^Bearer .+/);
});

test("a finding's evidence falls back to its publication's file when the run names none", async ({ page }) => {
  const authorization = await stubRun(page, unread);
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
  await page.getByText("outcome-a").click();
  await expect(page.getByText("A synthetic page.").first()).toBeVisible();
  await expect(notice(page)).toBeVisible();
  expect((await axe(page).include("[role=note]").analyze()).violations).toEqual([]);
  expect(authorization[0]).toMatch(/^Bearer .+/);
});

const listed = (files: unknown[]) => json({ items: files });
const file = (id: string, sha256: string) => ({ id, recorded: "2026-12-01T00:00:00Z", authorId: "u1", content: { publicationVersionId: "v1", sha256, name: `${id}.pdf` } });

/** Opens the first paper's first finding from Data's table. */
const openFinding = async (page: Page) => {
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
  await page.getByText("outcome-a").click();
};

test("a finding's evidence says the PDF is not available when the publication lists no file", async ({ page }) => {
  await stubRun(page, unread);
  await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(listed([])));
  await openFinding(page);
  // With no file the evidence opens on its Source text tab.
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  await expect(page.getByText("PDF is not available for this paper.")).toBeVisible();
});

test("the file list is read once a finding is open, and once across two opens", async ({ page }) => {
  await stubRun(page, unread);
  let reads = 0;
  await page.route(`**${api}/publication/pub1/file`, (route) => {
    reads++;
    return route.fulfill(listed([file("f1", "")]));
  });
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
  await expect(page.getByRole("treeitem", { name: /outcome-a/ })).toBeVisible();
  expect(reads).toBe(0);
  await page.getByText("outcome-a").click();
  await expect(page.getByText("A synthetic page.").first()).toBeVisible();
  // Closing the evidence and opening the finding again mounts it anew.
  await page.getByRole("button", { name: "Close evidence" }).click();
  await expect(page.getByText("A synthetic page.")).toHaveCount(0);
  await page.getByRole("treeitem", { name: /outcome-a/ }).click();
  await expect(page.getByText("A synthetic page.").first()).toBeVisible();
  expect(reads).toBe(1);
});

test.describe("when the paper's file route fails", () => {
  test.use({ tolerated: [`${api}/publication/pub1/file/f1`] });

  test("a finding's evidence says the PDF could not be loaded, not that it is missing", async ({ page }) => {
    await stubRun(page);
    await page.route(`**${api}/publication/pub1/file/f1`, (route) => route.fulfill({ status: 500, body: "boom" }));
    await page.goto("/topics/t1/topic-review/data?mode=table");
    await page.getByRole("button", { name: /A synthetic paper/ }).click();
    await page.getByText("outcome-a").click();
    await expect(page.getByText("The PDF could not be loaded.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("PDF is not available for this paper.")).toHaveCount(0);
  });
});

for (const [name, served] of [["", run], [" from its publication's file when the run names none", unread]] as const)
  test(`a unit page opens its paper's PDF${name}, read with the session's token`, async ({ page }) => {
    const authorization = await stubRun(page, served);
    const item = {
      key: "i1",
      kind: "value",
      selected: true,
      contentSha256: "",
      mandatory: false,
      tier: "",
      seconds: 0,
      summary: "Check the event count.",
      evidenceKeys: ["e1"],
      covers: [],
      rowKey: "f1",
      field: "n_events",
    };
    await page.route(new RegExp(`${api}/topic/t1/run/r1/review-set(\\?.*)?$`), (route) =>
      route.fulfill(json({ items: [{ id: "rs1", topicId: "t1", runId: "r1", paperId: "p1", reviewItems: [item] }] })),
    );
    await page.goto(`/topics/t1/topic-review/units/${encodeURIComponent("p1 i1")}?run=r1`);
    await expect(page.getByRole("region", { name: "Page 1" })).toBeVisible();
    await expect(page.getByText("A synthetic page.").first()).toBeVisible();
    await expect(notice(page)).toHaveCount(name ? 1 : 0);
    expect(authorization[0]).toMatch(/^Bearer .+/);
  });

test("a link naming a run and a paper opens Data on that run with the paper open, and keeps the run", async ({ page }) => {
  await stubRun(page);
  const later = { ...run, id: "r2", name: "run-2", recorded: "2026-12-02T00:00:00Z" };
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run, later] })));
  await page.goto("/topics/t1/topic-review/data?mode=table&open=p1&paper=p1&run=r1");
  await expect(page.getByText("run-1")).toBeVisible();
  await expect(page.getByText("run-2")).toHaveCount(0);
  await expect(page.getByText("outcome-a")).toBeVisible();
  await expect(page).toHaveURL(/run=r1/);
  await expect(page).toHaveURL(/open=p1/);
});
