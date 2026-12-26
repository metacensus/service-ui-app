import { apiPrefix as api, type Paper, type Publication } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./app";

test.use({
  signedIn: true,
  tolerated: [`${api}/topic/t1/run`, `${api}/topic/t1/protocol`],
});

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

const publication = (id: string, title: string): Publication => ({
  id,
  recorded: "2026-01-01T00:00:00Z",
  identifiers: [],
  title,
  journal: "Journal of Sleep",
  published: { year: "2023", month: "Mar", day: "4", season: "", medlineDate: "" },
  abstract: "",
  authors: [{ family: "Smith", given: "Ada", literal: "", orcid: "" }],
});

const papers: Paper[] = [
  { id: "p1", recorded: "2026-01-01T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication: publication("pub1", "Dose finding") },
  { id: "p2", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub2", authorId: "u1", publication: publication("pub2", "Sleep extension") },
];

/** A topic whose two papers share a year and a first author, and a run with a result for each. */
async function serveTopic(page: Page) {
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: papers })));
  for (const paper of papers) {
    await page.route(`**${api}/topic/t1/paper/${paper.id}`, (route) => route.fulfill(json(paper)));
    await page.route(`**${api}/publication/${paper.publicationId}`, (route) => route.fulfill(json(paper.publication)));
  }
  await page.route(`**${api}/publication/*/file`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded: "2026-01-01T00:00:00Z", content: { name: "Test User", email: "test@example.com", country: "US" } })),
  );
  await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: [{ id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [], seal: {} }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) =>
    route.fulfill(json({ items: papers.map((p) => ({ id: `res-${p.id}`, paperId: p.id, schemaVersion: "s1", rows: 0 })) })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result/*`, (route) =>
    route.fulfill(json({ id: "res", paperId: "p1", evidence: [], rows: [] })),
  );
}

/** Opens the paper's preview by hover, then by keyboard focus, and reads its title. */
async function previewsTitle(page: Page, link: Locator, title: string, before: Locator) {
  const preview = page.locator(".mc-entity-ref-preview");
  // React Aria counts a hover once the pointer has moved on the page.
  await page.mouse.move(1, 1);
  await link.hover();
  await expect(preview).toContainText(title);
  await page.mouse.move(1, 1);
  await expect(preview).toBeHidden();
  // Tab from the control before it, as a keyboard user does; a table's row takes Arrow Right into its first cell.
  await before.focus();
  for (let keys = 0; keys < 12 && !(await link.evaluate((el) => el === document.activeElement)); keys++)
    await page.keyboard.press((await page.evaluate(() => document.activeElement?.getAttribute("role"))) === "row" ? "ArrowRight" : "Tab");
  await expect(link).toBeFocused();
  await expect(preview).toContainText(title);
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
}

test("two papers of one year and first author read apart on the papers table, and keep their letters", async ({ page }) => {
  await serveTopic(page);
  await page.goto("/topics/t1/topic-papers");
  const table = page.getByRole("grid", { name: "Papers" });
  await expect(table.getByRole("link", { name: /^Paper: 2023a\sSmith/ })).toBeVisible();
  // The table lists the latest added first.
  const latest = table.getByRole("link", { name: /^Paper: 2023b\sSmith/ });
  await expect(latest).toBeVisible();
  await previewsTitle(page, latest, "Sleep extension", page.getByRole("searchbox", { name: "Search papers" }));
});

test("the results index and each paper's page read them apart, with the same letters", async ({ page }) => {
  await serveTopic(page);
  await page.goto("/topics/t1/topic-review/results");
  const index = page.getByRole("grid", { name: "Papers with results" });
  await expect(index.getByRole("link")).toHaveText([/2023a\sSmith/, /2023b\sSmith/]);
  await previewsTitle(page, index.getByRole("link", { name: /2023a\sSmith/ }), "Dose finding", page.getByRole("searchbox", { name: "Search papers by name" }));

  await index.getByRole("link", { name: /2023b\sSmith/ }).click();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toContainText(/2023b\sSmith/);
  await expect(page.getByRole("link", { name: /^Previous: 2023a\sSmith/ })).toBeVisible();
  await previewsTitle(page, heading.getByRole("link"), "Sleep extension", page.getByRole("link", { name: "All papers with results" }));
});
