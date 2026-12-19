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
  reviewSets: /\/review-set(\?.*)?$/,
  judgments: /\/judgment$/,
};
const FAILURES = [
  ["a 403", 403],
  ["repeated 500s", 500],
] as const;
const forEachFailure = (run: (name: string, status: number) => void) => FAILURES.forEach(([name, status]) => run(name, status));

/** Fails every read of `re` until `s.on` is false. */
async function failing(page: Page, re: RegExp, status: number) {
  const s = { on: true, failed: 0 };
  await page.route((url) => re.test(url.pathname + url.search), (route) => {
    if (!s.on || route.request().method() !== "GET") return route.fallback();
    s.failed++;
    return route.fulfill(json({ error: "x", code: status === 403 ? "forbidden" : "internal" }, status));
  });
  return s;
}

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
    await page.waitForTimeout(60);
  }
}

const removal = (paperId: string): Removal => ({ paperId, why: "A letter, not a study", acts: [act("u2", "Confirmed", "2026-12-01T17:00:00Z")] });

const TASK = `/topics/t1/topic-review/units/${encodeURIComponent("p1 k0")}`;

test.describe("a review task", () => {
  const reads = ["results", "result", "reviewSets", "approved"] as const;
  for (const read of reads)
    forEachFailure((name, status) =>
      test(`keeps the typed note when the ${read} are read again and fail with ${name}`, async ({ page }) => {
        await page.clock.install();
        await serveApprovedRun(page, { revision: 1 });
        await page.goto(TASK);
        await page.getByLabel("Reject").check();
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
      await page.getByLabel("Reject").check();
      const note = page.getByLabel("Why is it wrong?");
      await note.fill("Typed note");
      const s = await failing(page, READS.judgments, status);
      await poke(page);
      expect(s.failed).toBeGreaterThan(0);
      await expect(page.getByTestId("task-page-message")).toHaveCount(0);
      if (status !== 403) await expect(note).toHaveValue("Typed note");
      s.on = false;
      await poke(page);
      await expect(page.getByTestId("task-page-message")).toHaveCount(0);
    }),
  );
});

test.describe("the Review page", () => {
  for (const read of ["results", "result", "reviewSets", "runs", "judgments"] as const)
    forEachFailure((name, status) =>
      test(`keeps its list when the ${read} are read again and fail with ${name}`, async ({ page }) => {
        await page.clock.install();
        await serveApprovedRun(page, { revision: 1 });
        await page.goto("/topics/t1/topic-review");
        await expect(page.getByText("Showing 4 of 4")).toBeVisible();
        const s = await failing(page, READS[read], status);
        await poke(page);
        expect(s.failed).toBeGreaterThan(0);
        await expect(page.getByText("Showing 4 of 4")).toBeVisible();
        await expect(page.locator("main")).not.toContainText(/could not be|No extraction|no extraction/i);
        s.on = false;
        await poke(page);
        await expect(page.getByText("Showing 4 of 4")).toBeVisible();
      }),
    );
});

test.describe("the Schema page", () => {
  for (const read of ["results", "result", "runs", "vocabulary"] as const)
    forEachFailure((name, status) =>
      test(`keeps its schema and counts when the ${read} are read again and fail with ${name}`, async ({ page }) => {
        await page.clock.install();
        await serveApprovedRun(page, { revision: 1 });
        await page.goto("/topics/t1/topic-review/schema");
        const counts = page.getByRole("status").filter({ hasText: "papers read" });
        await expect(counts).toContainText("4 of 4 papers read");
        const s = await failing(page, READS[read], status);
        await poke(page);
        expect(s.failed).toBeGreaterThan(0);
        await expect(page.locator("main")).not.toContainText(/No extraction schema|could not be read/);
        s.on = false;
        await poke(page);
        await expect(page.locator("main")).not.toContainText(/No extraction schema|could not be read/);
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
      await page.getByLabel("Select Synthetic study 1", { exact: true }).check();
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
      await summary.getByRole("button", { name: "Try again" }).click();
      await page.clock.runFor(3000);
      await expect(summary).toContainText("2 of 4 papers approved");
      await expect(summary).not.toContainText("out of date");
      await expect(reason).toHaveValue("Typed reason");
    }),
  );

  test("says a removal is saved when its answer was lost and the latest version holds it", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 1 });
    await page.goto("/topics/t1/topic-review/data?mode=table");
    await page.getByLabel("Select Synthetic study 1", { exact: true }).check();
    await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
    await page.getByLabel("Reason (required)").fill("Typed reason");
    await page.route(`**${R}/approved-run`, (route) => {
      if (route.request().method() === "GET") return route.fallback();
      const body = route.request().postDataJSON() as { removed: Removal[] };
      served.approved = { revision: 2, removed: body.removed, userId: "u1" };
      return route.fulfill(json({ error: "x", code: "internal" }, 502));
    });
    await page.getByRole("dialog").getByRole("button", { name: /^Remove Synthetic study 1$/ }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Removed" })).toContainText("Removed Synthetic study 1. 3 of 4 papers are approved.");
    await expect(page.getByTestId("approved-summary")).toContainText("3 of 4 papers approved");
    await expect(page.locator("main")).not.toContainText("save again");
  });

  test("says an applied suggestion is saved when its answer was lost and the latest version holds it", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 3, removed: [removal("p2")] });
    const proposed = [removal("p2"), { paperId: "p4", why: "No outcome of interest", acts: [act("u1", "Produced", "2026-12-05T09:00:00Z")] }];
    served.messages.push(
      { topicId: "t1", runId: "r1", userId: "u1", seq: 1, role: "Member" as never, text: "Which papers should leave?", cites: [] },
      { topicId: "t1", runId: "r1", userId: "u1", seq: 2, role: "Agent" as never, text: "One paper reports no outcome.", cites: [], proposal: { baseRevision: 3, removed: proposed } },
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
    await expect(page.locator("main")).not.toContainText("didn’t go through");
  });
});

test("the out-of-date line passes axe", async ({ page }) => {
  await page.clock.install();
  await serveApprovedRun(page, { revision: 1, removed: [removal("p2")] });
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await expect(page.getByTestId("approved-summary")).toContainText("3 of 4 papers approved");
  await failing(page, READS.approved, 500);
  await poke(page);
  await expect(page.getByTestId("approved-summary")).toContainText("out of date");
  expect((await axe(page).analyze()).violations).toEqual([]);
});
