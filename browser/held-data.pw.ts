import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";
import { act, json, serveApprovedRun, type Removal } from "./approvedRunApi";

// A read that fails after the page holds its data leaves what the page shows as it is.
// The failures the specs provoke are logged by the browser as failed requests.
const R = `${api}/topic/t1/run/r1`;
test.use({
  signedIn: true,
  tolerated: [`${api}/topic/t1/run`, `${api}/topic/t1/paper`, ...["judgment", "result", "result/res1", "vocabulary", "review-set", "approved-run", "message"].map((path) => `${R}/${path}`)],
});

const READS = {
  runs: /\/topic\/t1\/run$/,
  results: /\/run\/r1\/result$/,
  result: /\/result\/res1$/,
  vocabulary: /\/vocabulary$/,
  papers: /\/topic\/t1\/paper$/,
  approved: /\/approved-run(\?.*)?$/,
  judgments: /\/judgment$/,
};
const FAILURES = [
  ["a 403", 403],
  ["repeated 500s", 500],
] as const;
const forEachFailure = (run: (name: string, status: number) => void) => FAILURES.forEach(([name, status]) => run(name, status));

/** Fails every read of `re` until `s.on` is false; a 403 answers `forbidden` unless `code` names another. */
async function failing(page: Page, re: RegExp, status: number, code = status === 403 ? "forbidden" : "internal") {
  const s = { on: true, failed: 0 };
  await page.route((url) => re.test(url.pathname + url.search), (route) => {
    if (!s.on || route.request().method() !== "GET") return route.fallback();
    s.failed++;
    return route.fulfill(json({ error: "x", code }, status));
  });
  return s;
}

/** Counts the page's fetches that have been called and not yet settled. */
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    const w = window as unknown as { fetching: number };
    w.fetching = 0;
    const fetched = window.fetch;
    window.fetch = (...args) => {
      w.fetching++;
      return fetched.apply(window, args).finally(() => w.fetching--);
    };
  }),
);

/** Brings the page back to its data: every read is stale and the window regains focus. */
async function poke(page: Page) {
  await page.clock.fastForward(11 * 60_000);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new Event("visibilitychange"));
  });
  for (let i = 0; i < 6; i++) {
    await page.clock.runFor(3000);
    await expect.poll(() => page.evaluate(() => (window as unknown as { fetching: number }).fetching)).toBe(0);
  }
}

const removal = (paperId: string): Removal => ({ paperId, why: "A letter, not a study", acts: [act("u2", "Confirmed", "2026-12-01T17:00:00Z")] });

const TASK = `/topics/t1/topic-review/units/${encodeURIComponent("p1 k0")}`;

test.describe("a review task", () => {
  const reads = ["results", "result", "approved"] as const;
  for (const read of reads)
    forEachFailure((name, status) =>
      test(`keeps the typed note when the ${read} are read again and fail with ${name}`, async ({ page }) => {
        await page.clock.install();
        await serveApprovedRun(page, { revision: 1 });
        await page.goto(TASK);
        await page.getByRole("button", { name: "Reject" }).click();
        const note = page.getByLabel("Why is it wrong?");
        await note.fill("Typed note");
        const s = await failing(page, READS[read], status);
        await poke(page);
        expect(s.failed).toBeGreaterThan(0);
        await expect(note).toHaveValue("Typed note");
        await expect(page.getByTestId("task-page-message")).toHaveCount(0);
        s.on = false;
        await poke(page);
        await expect(note).toHaveValue("Typed note");
      }),
    );

  forEachFailure((name, status) =>
    test(`keeps the typed note when the judgments are read again and fail with ${name}`, async ({ page }) => {
      await page.clock.install();
      await serveApprovedRun(page, { revision: 1 });
      await page.goto(TASK);
      await page.getByRole("button", { name: "Reject" }).click();
      const note = page.getByLabel("Why is it wrong?");
      await note.fill("Typed note");
      const s = await failing(page, READS.judgments, status);
      await poke(page);
      expect(s.failed).toBeGreaterThan(0);
      await expect(page.getByTestId("task-page-message")).toHaveCount(0);
      await expect(note).toHaveValue("Typed note");
      s.on = false;
      await poke(page);
      await expect(page.getByTestId("task-page-message")).toHaveCount(0);
      await expect(note).toHaveValue("Typed note");
    }),
  );

  test("is read-only while the judgments are read again and refused for a non-member, and decides again once they are read", async ({ page }) => {
    await page.clock.install();
    await serveApprovedRun(page, { revision: 1 });
    await page.goto(TASK);
    const decision = page.getByRole("group", { name: "Decision" });
    await expect(decision).toBeVisible();
    const s = await failing(page, READS.judgments, 403, "not_member");
    await poke(page);
    expect(s.failed).toBeGreaterThan(0);
    await expect(page.getByTestId("task-decide")).toContainText("Only the topic's members decide review items.");
    await expect(decision).toHaveCount(0);
    await expect(page.getByTestId("task-page-message")).toHaveCount(0);
    s.on = false;
    await poke(page);
    await expect(decision).toBeVisible();
  });
});

test.describe("the Review page", () => {
  for (const read of ["results", "result", "runs", "judgments"] as const)
    forEachFailure((name, status) =>
      test(`keeps its list when the ${read} are read again and fail with ${name}`, async ({ page }) => {
        await page.clock.install();
        await serveApprovedRun(page, { revision: 1 });
        await page.goto("/topics/t1/topic-review");
        await expect(page.getByTestId("review-progress")).toContainText("4 left · 0 of 4 decided");
        const s = await failing(page, READS[read], status);
        await poke(page);
        expect(s.failed).toBeGreaterThan(0);
        await expect(page.getByTestId("review-progress")).toContainText("4 left · 0 of 4 decided");
        await expect(page.locator("body")).not.toContainText(/could not be|No extraction|no extraction/i);
        s.on = false;
        await poke(page);
        await expect(page.getByTestId("review-progress")).toContainText("4 left · 0 of 4 decided");
      }),
    );
});

/** Serves the run with one frame, so the Schema page has an entity to show. */
const withFrame = (page: Page) =>
  page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(
      json({
        items: [
          {
            id: "r1",
            recorded: "2026-12-01T00:00:00Z",
            topicId: "t1",
            name: "run-1",
            papers: [],
            seal: {},
            frames: [{ version: "s1", sha256: "", entities: [{ name: "Study", parent: "", key: ["Sample size"], fields: [{ name: "Sample size", type: "number", description: "", mode: "stated", required: false, vocabulary: "" }] }] }],
          },
        ],
      }),
    ),
  );

test.describe("the Schema page", () => {
  for (const read of ["results", "result", "runs", "vocabulary", "papers"] as const)
    forEachFailure((name, status) =>
      test(`keeps its schema and counts when the ${read} are read again and fail with ${name}`, async ({ page }) => {
        await page.clock.install();
        await serveApprovedRun(page, { revision: 1 });
        await withFrame(page);
        await page.goto("/topics/t1/topic-review/schema");
        const entity = page.getByText("Study", { exact: true });
        await expect(entity).toBeVisible();
        const s = await failing(page, READS[read], status);
        await poke(page);
        expect(s.failed).toBeGreaterThan(0);
        await expect(entity).toBeVisible();
        await expect(page.locator("body")).not.toContainText(/No extraction schema|could not be read/);
        s.on = false;
        await poke(page);
        await expect(entity).toBeVisible();
        await expect(page.locator("body")).not.toContainText(/No extraction schema|could not be read/);
      }),
    );
});

test.describe("the Data page", () => {
  for (const read of ["results", "result", "papers", "runs", "vocabulary"] as const)
    forEachFailure((name, status) =>
      test(`keeps its index and a paper's rows when the ${read} are read again and fail with ${name}`, async ({ page }) => {
        await page.clock.install();
        await serveApprovedRun(page, { revision: 1 });
        await page.goto("/topics/t1/topic-review/data?mode=table");
        await page.getByRole("button", { name: /Synthetic study 1/ }).click();
        const rows = page.getByRole("treeitem").first();
        const index = page.getByText(/2021\sSynthetic study 4/);
        await expect(rows).toBeVisible();
        const s = await failing(page, READS[read], status);
        await poke(page);
        expect(s.failed).toBeGreaterThan(0);
        await expect(rows).toBeVisible();
        await expect(index).toBeVisible();
        await expect(page.locator("body")).not.toContainText(/Could not load|No extracted data/);
        s.on = false;
        await poke(page);
        await expect(rows).toBeVisible();
        await expect(index).toBeVisible();
      }),
    );
});

test.describe("the approved version", () => {
  forEachFailure((name, status) =>
    test(`keeps the old list, says it may be out of date, and keeps the reason when it is read again and fails with ${name}`, async ({ page }) => {
      await page.clock.install();
      const served = await serveApprovedRun(page, { revision: 1, removed: [removal("p2")] });
      await page.goto("/topics/t1/topic-review/data?mode=table");
      const summary = page.getByTestId("approved-summary");
      await expect(summary).toContainText("3 of 4 papers approved");
      await expect(summary).not.toContainText("out of date");
      await page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true }).check();
      await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
      const reason = page.getByLabel("Reason (required)");
      await reason.fill("Typed reason");
      served.approved = { revision: 2, removed: [removal("p2"), removal("p4")], userId: "u2" };
      const s = await failing(page, READS.approved, status);
      await poke(page);
      expect(s.failed).toBeGreaterThan(0);
      await expect(reason).toHaveValue("Typed reason");
      await expect(summary).toContainText("3 of 4 papers approved");
      await expect(summary).toContainText("This list may be out of date: the last check failed.");
      s.on = false;
      await poke(page);
      await expect(summary).toContainText("2 of 4 papers approved");
      await expect(summary).not.toContainText("out of date");
      await expect(reason).toHaveValue("Typed reason");
    }),
  );

  test("says a removal is saved when its answer was lost and the latest version holds it", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 1 });
    await page.goto("/topics/t1/topic-review/data?mode=table");
    await page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true }).check();
    await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
    await page.getByLabel("Reason (required)").fill("Typed reason");
    await page.route(`**${R}/approved-run`, (route) => {
      if (route.request().method() === "GET") return route.fallback();
      const body = route.request().postDataJSON() as { removed: Removal[] };
      served.approved = { revision: 2, removed: body.removed, userId: "u1" };
      return route.fulfill(json({ error: "x", code: "internal" }, 502));
    });
    await page.getByRole("dialog").getByRole("button", { name: /^Remove 2021\sSynthetic study 1$/ }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Removed" })).toContainText(/Removed 2021\sSynthetic study 1\. 3 of 4 papers are approved\./);
    await expect(page.getByTestId("approved-summary")).toContainText("3 of 4 papers approved");
    await expect(page.locator("body")).not.toContainText("save again");
  });

  test("says an applied suggestion is saved when its answer was lost and the latest version holds it", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 3, removed: [removal("p2")] });
    const proposed = [removal("p2"), { paperId: "p4", why: "No outcome of interest", acts: [act("u1", "Produced", "2026-12-05T09:00:00Z")] }];
    served.messages.push(
      { topicId: "t1", runId: "r1", userId: "u1", seq: 1, role: "Member" as never, text: "Which papers should leave?", cites: [], inReplyTo: 0 },
      { topicId: "t1", runId: "r1", userId: "u1", seq: 2, role: "Agent" as never, text: "One paper reports no outcome.", cites: [], inReplyTo: 1, proposal: { baseRevision: 3, removed: proposed } },
    );
    await page.route(`**${R}/approved-run`, (route) => {
      if (route.request().method() === "GET") return route.fallback();
      const body = route.request().postDataJSON() as { removed: Removal[] };
      served.approved = { revision: 4, removed: body.removed, userId: "u1" };
      return route.fulfill(json({ error: "x", code: "internal" }, 502));
    });
    await page.goto("/topics/t1/topic-review/data?mode=chat");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText("Applied.")).toBeVisible();
    await expect(page.getByTestId("chat-summary")).toContainText("2 of 4 papers");
    await expect(page.locator("body")).not.toContainText("didn’t go through");
  });
});

test("the out-of-date line offers no Try again where the re-read was refused", async ({ page }) => {
  await page.clock.install();
  await serveApprovedRun(page, { revision: 1, removed: [removal("p2")] });
  await page.goto("/topics/t1/topic-review/data?mode=table");
  const summary = page.getByTestId("approved-summary");
  await expect(summary).toContainText("3 of 4 papers approved");
  const s = await failing(page, READS.approved, 403, "not_member");
  await poke(page);
  expect(s.failed).toBeGreaterThan(0);
  await expect(summary).toContainText("This list may be out of date: the last check failed.");
  await expect(summary).toContainText("3 of 4 papers approved");
  await expect(summary.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("the out-of-date line passes axe, and its Try again reads the version again", async ({ page }) => {
  await page.clock.install();
  const served = await serveApprovedRun(page, { revision: 1, removed: [removal("p2")] });
  await page.goto("/topics/t1/topic-review/data?mode=table");
  const summary = page.getByTestId("approved-summary");
  await expect(summary).toContainText("3 of 4 papers approved");
  const s = await failing(page, READS.approved, 500);
  await poke(page);
  await expect(summary).toContainText("out of date");
  expect((await axe(page).analyze()).violations).toEqual([]);
  served.approved = { revision: 2, removed: [removal("p2"), removal("p4")], userId: "u2" };
  s.on = false;
  await summary.getByRole("button", { name: "Try again" }).click();
  await expect(summary).toContainText("2 of 4 papers approved");
  await expect(summary).not.toContainText("out of date");
});
