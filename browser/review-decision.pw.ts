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
async function serveTask(
  page: Page,
  judgments: Judgment[] = [],
  kind = "value",
  papers: Paper[] = [{ ...paper, publication } as Paper],
  { summary = "Sample size", rows = 1 }: { summary?: string; rows?: number } = {},
) {
  const keys = Array.from({ length: rows }, (_, i) => `s${i + 1}`);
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
        rows: keys.map((key) => ({
          entity: "Study",
          key,
          parentKey: "",
          cells: [{ field: "Sample size", values: [{ kind: "Number", number: "120" }], evidenceKeys: ["a1"] }],
        })),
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
                summary,
                evidenceKeys: ["a1"],
                covers: keys.map((rowKey) => ({ rowKey, field: "Sample size" })),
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

test("a clash pair's first paper reads 2023a Smith on the Review list and the task page", async ({ page }) => {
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

  await page.getByRole("button", { name: "Correct" }).click();
  await expect(page.getByLabel("Corrected value")).toBeFocused();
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

  const decision = page.getByRole("group", { name: "Decision" });
  await expect(decision.getByRole("button", { name: "Confirm" })).toBeVisible();
  await expect(decision.getByRole("button", { name: "Reject" })).toBeVisible();
  await expect(decision.getByRole("button", { name: "Correct" })).toHaveCount(0);
});

test("the task names another member's judgment and note, and shows none as the member's own", async ({ page }) => {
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

  for (const [act, field] of [
    ["Reject", "Why is it wrong?"],
    ["Correct", "Corrected value"],
  ] as const)
    test(`${act}'s refusal sits in its first field, which takes focus`, async ({ page }) => {
      await serveTask(page);
      await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) =>
        route.request().method() === "POST"
          ? route.fulfill(json({ error: "not a member", code: "not_member" }, 403))
          : route.fallback(),
      );
      await page.goto(task);

      await page.getByRole("button", { name: act, exact: true }).click();
      await page.getByLabel(field).fill("118");
      await page.getByRole("button", { name: /^Save/ }).click();
      await expect(page.getByLabel(field)).toBeFocused();
      await expect(page.getByLabel(field)).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByLabel(field)).toHaveAccessibleDescription(/Only the topic's members/);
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
    await expect(page.getByTestId("task-decide")).toContainText("read-only", { timeout: 10_000 });
    await expect(page.getByRole("group", { name: "Decision" })).toHaveCount(0);
  });
});

test("Correct and Reject open their field under the row, and close back to their button", async ({ page }) => {
  await serveTask(page);
  await page.goto(task);

  const reject = page.getByRole("button", { name: "Reject", exact: true });
  const correct = page.getByRole("button", { name: "Correct", exact: true });
  await expect(reject).toHaveAttribute("aria-expanded", "false");
  await reject.click();
  await expect(reject).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("Why is it wrong?")).toBeFocused();
  await reject.click();
  await expect(page.getByLabel("Why is it wrong?")).toHaveCount(0);
  await expect(reject).toBeFocused();

  await correct.click();
  await expect(page.getByLabel("Corrected value")).toBeFocused();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Corrected value")).toHaveCount(0);
  await expect(correct).toBeFocused();
});

test("a rejection needs its reason, and Enter in the reason saves it", async ({ page }) => {
  await serveTask(page);
  let posted: JudgmentCreateRequest | undefined;
  await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted = route.request().postDataJSON();
    return route.fulfill(json({ ...rejected, ...posted, id: "j2", userId: "u1" }));
  });
  await page.goto(task);

  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("button", { name: "Save rejection" })).toBeDisabled();
  await page.getByLabel("Why is it wrong?").fill("Wrong row.");
  await page.keyboard.press("Enter");
  await expect.poll(() => posted?.acts[0]).toMatchObject({ act: "Rejected", note: "Wrong row." });
  await expect(page).toHaveURL(/units\//);
  await expect(page.getByRole("button", { name: "Reject", exact: true })).toBeFocused();
});

test("Enter with no reason posts nothing, and Shift+Enter breaks the line", async ({ page }) => {
  await serveTask(page);
  const posts: string[] = [];
  await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts.push(route.request().postData() ?? "");
    return route.fulfill(json({ ...rejected, id: "j2", userId: "u1" }));
  });
  await page.goto(task);

  await page.getByRole("button", { name: "Reject" }).click();
  const reason = page.getByLabel("Why is it wrong?");
  await page.keyboard.press("Enter");
  await expect(reason).toBeFocused();
  await expect(reason).toHaveValue("");
  await reason.fill("Line one");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("line two");
  await expect(reason).toHaveValue("Line one\nline two");
  expect(posts).toEqual([]);
});

test.describe("a refused Confirm", () => {
  test.use({ tolerated: [`${api}/topic/t1/run/r1/judgment`] });

  test("closes the correction form, shows the refusal, and returns focus to Confirm", async ({ page }) => {
    await serveTask(page);
    await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) =>
      route.request().method() === "POST"
        ? route.fulfill(json({ error: "not a member", code: "not_member" }, 403))
        : route.fallback(),
    );
    await page.goto(task);

    await page.getByRole("button", { name: "Correct", exact: true }).click();
    await page.getByLabel("Corrected value").fill("118");
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByText("Only the topic's members decide review items.")).toBeVisible();
    await expect(page.getByLabel("Corrected value")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Confirm" })).toBeFocused();
  });
});

test("the scope line says how many rows one decision covers", async ({ page }) => {
  await serveTask(page, [], "value", undefined, { rows: 3 });
  await page.goto(task);
  await expect(page.getByTestId("task-scope")).toHaveText("Applies to 3 rows; the decision covers every one.");
});

for (const [width, height] of [[1440, 900], [375, 812]] as const)
  test(`the question and its three buttons are in the first view at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await serveTask(page);
    // A member, so the page draws no join band above the task.
    await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
    await page.route(`**${api}/user/u1`, (route) => route.fulfill(json({ id: "u1", content: { name: "Test User" } })));
    await page.goto(task);

    const decide = page.getByTestId("task-decide");
    await expect(page.getByTestId("task-focus-question")).toBeInViewport({ ratio: 1 });
    for (const name of ["Confirm", "Correct", "Reject"])
      await expect(decide.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(page.getByText("Should Sample size")).toHaveCount(1);
    await expect(page.getByTestId("task-header")).not.toContainText(/question/i);
    await expect(decide).toContainText("Should Sample size = 120");
    await expect(decide.getByRole("group", { name: "Decision" })).toBeVisible();

    await page.getByRole("button", { name: "Reject" }).click();
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

test("the item's kind and source line sit in Where the value comes from, not in the header or the Question card", async ({ page }) => {
  await serveTask(page);
  await page.goto(task);

  const where = page.getByRole("heading", { name: "Where the value comes from" }).locator("xpath=ancestor::section[1]");
  await expect(where).toContainText(/value · Methods/i);
  const question = page.getByRole("heading", { name: /^Question/ }).locator("xpath=ancestor::section[1]");
  await expect(question).not.toContainText("Methods");
  await expect(page.getByTestId("task-header")).not.toContainText("Methods");
});

test("a three-line title and an earlier own decision still leave the three buttons in the first view at 375x812", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const earlier: Judgment = { ...rejected, id: "j0", userId: "u1", acts: [{ ...rejected.acts[0]!, act: Provenance_Act.Confirmed, note: "" }] };
  const summary = "Total adult participants randomised across every site of the multicentre trial";
  await serveTask(page, [earlier], "value", undefined, { summary });
  // A member, so the page draws no join band above the task.
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`**${api}/user/u1`, (route) => route.fulfill(json({ id: "u1", content: { name: "Test User" } })));
  await page.goto(task);

  await expect(page.getByText("Your latest decision")).toBeVisible();
  const lines = await page.getByTestId("task-header-title").evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  expect(lines).toBeGreaterThanOrEqual(3);
  const decide = page.getByTestId("task-decide");
  for (const name of ["Confirm", "Correct", "Reject"])
    await expect(decide.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
});
