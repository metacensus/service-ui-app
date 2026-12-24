import {
  apiPrefix as api,
  Provenance_Act,
  type Judgment,
  type JudgmentCreateRequest,
  type Paper,
  type Publication,
  type UserSigned,
} from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

// A task decides its review item through the run's judgments.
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
const reviewer: UserSigned = {
  id: "u2",
  recorded: "2026-01-01T00:00:00Z",
  content: { name: "Bea Reviewer", email: "bea@example.com", country: "US" },
};

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

/** u2's judgment on item k1. */
const rejected: Judgment = {
  id: "j1",
  topicId: "t1",
  runId: "r1",
  userId: "u2",
  itemKey: "k1",
  contentSha256: "",
  acts: [
    {
      producer: { userId: "u2", runId: "", role: "", tool: "" },
      act: Provenance_Act.Rejected,
      method: "read",
      note: "The table says 118.",
      time: "2026-12-01T00:00:00Z",
    },
  ],
  corrected: [],
};

/** A run whose one paper has one item over its sample size, of `kind`, and the run's `judgments`. */
async function serveTask(page: Page, judgments: Judgment[] = [], kind = "value", papers: Paper[] = [{ ...paper, publication } as Paper]) {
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
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: papers })));
  await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/r1/review-set*`, (route) =>
    route.fulfill(
      json({
        items: [
          {
            id: "rs1",
            paperId: "p1",
            reviewItems: [
              {
                key: "k1",
                kind,
                selected: true,
                mandatory: true,
                seconds: 0,
                summary: "Sample size",
                evidenceKeys: ["a1"],
                covers: [{ rowKey: "s1", field: "Sample size" }],
              },
            ],
          },
        ],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u2" }] })));
  await page.route(`**${api}/user/u2`, (route) => route.fulfill(json(reviewer)));
  await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) => route.fulfill(json({ items: judgments })));
}

const smith = (id: string, n: number): Paper =>
  ({
    ...paper,
    id,
    publicationId: `pub${n}`,
    publication: { ...publication, id: `pub${n}`, title: `Trial ${n}`, published: { year: "2023", month: "", day: "", season: "", medlineDate: "" }, authors: [{ family: "Smith", given: "Ada", literal: "", orcid: "" }] },
  }) as Paper;

test("a clash pair reads 2023a Smith and 2023b Smith on the Review list and the task page", async ({ page }) => {
  await serveTask(page, [], "value", [smith("p1", 1), smith("p2", 2)]);
  await page.goto("/topics/t1/topic-review");
  const row = page.locator("[data-task-id]").first();
  await expect(row).toContainText(/2023a\sSmith/);
  await expect(page.getByLabel("Paper", { exact: true })).toContainText(/2023a\sSmith/);

  await page.goto(`/topics/t1/topic-review/units/${encodeURIComponent("p1 k1")}`);
  await expect(page.getByTestId("task-header-title").getByRole("link", { name: /2023a\sSmith/ })).toBeVisible();
});

const task = `/topics/t1/topic-review/units/${encodeURIComponent("p1 k1")}`;

test("a correction records one judgment on the item, with its value in the cell's kind", async ({ page }) => {
  await serveTask(page);
  let posted: JudgmentCreateRequest | undefined;
  await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted = route.request().postDataJSON();
    return route.fulfill(json({ ...rejected, ...posted, id: "j2", userId: "u1" }));
  });
  await page.goto(task);

  await page.getByLabel("Correct").check();
  await page.getByLabel("Corrected value").fill("118");
  await page.getByLabel("Note (optional)").fill("Table 1 says 118.");
  await page.getByRole("button", { name: "Save correction" }).click();

  await expect(page).toHaveURL(/\/topics\/t1\/topic-review$/);
  expect(posted).toMatchObject({
    topicId: "t1",
    runId: "r1",
    itemKey: "k1",
    acts: [{ producer: { userId: "u1" }, act: "Corrected", method: "read", note: "Table 1 says 118." }],
    corrected: [{ kind: "Number", number: "118" }],
  });
});

test("a confirmation records one judgment on the item", async ({ page }) => {
  await serveTask(page);
  let posted: JudgmentCreateRequest | undefined;
  await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted = route.request().postDataJSON();
    return route.fulfill(json({ ...rejected, ...posted, id: "j2", userId: "u1" }));
  });
  await page.goto(task);

  await page.getByLabel("Confirm").check();
  await page.getByRole("button", { name: "Confirm" }).click();

  await expect(page).toHaveURL(/\/topics\/t1\/topic-review$/);
  expect(posted).toMatchObject({
    topicId: "t1",
    runId: "r1",
    itemKey: "k1",
    acts: [{ producer: { userId: "u1" }, act: "Confirmed", method: "read", note: "" }],
    corrected: [],
  });
});

test("an item that is not a value offers no correction", async ({ page }) => {
  await serveTask(page, [], "reading");
  await page.goto(task);

  await expect(page.getByLabel("Confirm")).toBeVisible();
  await expect(page.getByLabel("Reject")).toBeVisible();
  await expect(page.getByLabel("Correct")).toHaveCount(0);
});

test("the task shows every member's judgment by name, and the member's own as theirs", async ({ page }) => {
  await serveTask(page, [rejected]);
  await page.goto(task);

  const history = page.getByTestId("task-history");
  await expect(history.getByText("Bea Reviewer")).toBeVisible();
  await expect(history.getByText("The table says 118.")).toBeVisible();
  await expect(page.getByTestId("task-header-count")).toHaveText("flagged");
  await expect(page.getByText("Your latest decision")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test.describe("when the topic refuses the member's judgment", () => {
  test.use({ tolerated: [`${api}/topic/t1/run/r1/judgment`] });

  test("the refusal shows at the controls", async ({ page }) => {
    await serveTask(page);
    await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) =>
      route.request().method() === "POST"
        ? route.fulfill(json({ error: "not a member", code: "not_member" }, 403))
        : route.fallback(),
    );
    await page.goto(task);

    await page.getByLabel("Reject").check();
    await page.getByLabel("Why is it wrong?").fill("Wrong row.");
    await page.getByRole("button", { name: "Reject" }).click();
    await expect(page.getByText("Only the topic's members decide review items.")).toBeVisible();
  });
});

test.describe("when no API serves judgments", () => {
  test.use({ tolerated: [`${api}/topic/t1/run/r1/judgment`] });

  test("the task is read-only, with a notice in place of the controls", async ({ page }) => {
    await serveTask(page);
    await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) =>
      route.fulfill(json({ error: "unavailable", code: "unavailable" }, 503)),
    );
    await page.goto(task);

    // The read retries a 503 before it settles.
    await expect(page.getByTestId("task-decision")).toContainText("read-only", { timeout: 10_000 });
    await expect(page.getByRole("radiogroup", { name: "Decision" })).toHaveCount(0);
  });
});
