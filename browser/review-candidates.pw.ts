import { apiPrefix as api, type Paper, type Publication } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

// Review's default list is the mandatory and the selected items; the unselected candidates sit behind a toggle.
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
const paper: Paper = {
  id: "p1",
  recorded: "2026-01-01T00:00:00Z",
  topicId: "t1", publicationId: "pub1", authorId: "u1",
};

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

async function serveRunWithCandidates(page: Page) {
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: [{ id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [], seal: {} }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) =>
    route.fulfill(json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "s1", rows: 0 }] })),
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
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [{ ...paper, publication }] })));
  // The run names no file, and the publication holds none.
  await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/r1/review-set*`, (route) =>
    route.fulfill(
      json({
        items: [
          {
            id: "rs1",
            paperId: "p1",
            reviewItems: [
              { key: "k1", kind: "value", selected: true, mandatory: false, seconds: 0, summary: "Selected judgment", evidenceKeys: ["a1"], covers: [] },
              { key: "k2", kind: "value", selected: false, mandatory: false, seconds: 0, summary: "Candidate judgment", evidenceKeys: ["a1"], covers: [] },
              { key: "k3", kind: "value", selected: true, mandatory: true, seconds: 0, summary: "Mandatory judgment", evidenceKeys: ["a1"], covers: [] },
            ],
          },
        ],
      }),
    ),
  );
}

test("Review lists mandatory, then selected items, and shows candidates on request", async ({ page }) => {
  await serveRunWithCandidates(page);
  await page.goto("/topics/t1/topic-review");
  const toggle = page.getByLabel("Show unselected candidates (+1)");
  const list = page.getByTestId("review-task-list").locator("li");
  await expect(toggle).not.toBeChecked();
  await expect(list).toHaveCount(2);
  // The required task heads the list, tagged in text, and is the one Start next opens.
  await expect(list.first()).toContainText("Required");
  await expect(list.first()).toContainText("Mandatory judgment");
  await expect(page.getByText("Tasks are grouped by kind; within each kind, required tasks come first, then those the run selected for a check.")).toBeVisible();
  await toggle.check();
  await expect(list).toHaveCount(3);
  await toggle.uncheck();
  await expect(list).toHaveCount(2);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
