import { apiPrefix as api } from "@metacensus/library-api";
import { axe, expect, tagged, test } from "./app";
import { act, json, serveApprovedRun, settled, type Removal } from "./approvedRunApi";

// The refusals the specs provoke (409, 429, 503) are logged by the browser as failed requests.
test.use({ signedIn: true, tolerated: [`${api}/topic/t1/run/r1/approved-run`, `${api}/topic/t1/run/r1/message`, `${api}/topic/t1/paper`, `${api}/topic/t1/run/r1/vocabulary`] });

const removed = (paperId: string, why: string): Removal => ({ paperId, why, acts: [act("u2", "Confirmed", "2026-12-01T17:00:00Z")] });
const TABLE = "/topics/t1/topic-review/data?mode=table";
const CHAT = "/topics/t1/topic-review/data?mode=chat";

test("the table counts the approved papers, and removing takes one reason for every paper chosen", async ({ page }) => {
  const held = removed("p2", "A letter, not a study");
  const served = await serveApprovedRun(page, { revision: 1, removed: [held] });
  await page.goto(TABLE);
  await expect(page.getByTestId("approved-summary")).toContainText("3 of 4 papers approved");
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.getByLabel("Select 2021\u00a0Synthetic study 1").check();
  await page.getByLabel("Select 2021\u00a0Synthetic study 3").check();
  await page.getByRole("button", { name: "Remove 2 from approved version" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Remove 2 papers$/ }).click();
  await expect(dialog.getByRole("alert")).toContainText(/reason/i);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await dialog.getByLabel("Reason (required)").fill("Duplicate cohort");
  await dialog.getByRole("button", { name: /^Remove 2 papers$/ }).click();
  await expect(page.getByTestId("approved-summary")).toContainText("1 of 4 papers approved");

  const body = served.posted.approvedRun.at(-1) as { expectedRevision: number; removed: Removal[] };
  expect(body.expectedRevision).toBe(1);
  expect(body.removed.map((r) => r.paperId)).toEqual(["p2", "p1", "p3"]);
  expect(body.removed[0]).toEqual(held);
  expect(body.removed[0]!.acts).toHaveLength(1);
  for (const added of body.removed.slice(1)) {
    expect(added.why).toBe("Duplicate cohort");
    expect(added.acts.map((a) => a.act)).toEqual(["Confirmed"]);
  }
  await expect(page.getByRole("button", { name: /put back/i })).toHaveCount(0);
});

test("a removed paper offers Put back only inside its own detail, which says who removed it, when and why", async ({ page }) => {
  const served = await serveApprovedRun(page, { revision: 1, removed: [removed("p2", "A letter, not a study")] });
  await page.goto(TABLE);
  await expect(page.getByLabel("Select 2021\u00a0Synthetic study 2")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /put back/i })).toHaveCount(0);

  await page.getByRole("button", { name: /Synthetic study 2/ }).click();
  const detail = page.getByTestId("removed-detail");
  await expect(detail).toContainText(`${tagged("u2", "Dana Ortiz")} removed it`);
  await expect(detail).toContainText("A letter, not a study");
  expect((await axe(page).analyze()).violations).toEqual([]);
  await detail.getByRole("button", { name: "Put back" }).click();
  await expect(page.getByTestId("approved-summary")).toContainText("4 of 4 papers approved");
  expect((served.posted.approvedRun.at(-1) as { removed: Removal[] }).removed).toEqual([]);
});

test("a stale save shows the latest list and who changed it, and keeps the reason and selection", async ({ page }) => {
  const served = await serveApprovedRun(page, {
    revision: 1,
    removed: [],
    staleOnce: { revision: 2, removed: [removed("p4", "Off topic")], userId: "u2" },
  });
  await page.goto(TABLE);
  await page.getByLabel("Select 2021\u00a0Synthetic study 1").check();
  await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason (required)").fill("Duplicate cohort");
  await dialog.getByRole("button", { name: /^Remove 2021\sSynthetic study 1$/ }).click();
  await expect(dialog.getByRole("alert")).toContainText("Dana Ortiz");
  await expect(dialog.getByLabel("Reason (required)")).toHaveValue("Duplicate cohort");
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await dialog.getByRole("button", { name: /^Remove 2021\sSynthetic study 1$/ }).click();
  await expect(page.getByTestId("approved-summary")).toContainText("2 of 4 papers approved");
  expect((served.posted.approvedRun.at(-1) as { expectedRevision: number }).expectedRevision).toBe(2);
});

test.describe("when no API serves the approved version", () => {
  test("the table lists the papers with no controls", async ({ page }) => {
  await serveApprovedRun(page);
  await page.route(`**${api}/topic/t1/run/r1/approved-run*`, (route) => route.fulfill(json({ error: "no", code: "unimplemented" }, 501)));
  await page.goto(TABLE);
  await expect(page.getByText(/2021\sSynthetic study 1/)).toBeVisible();
  await expect(page.getByTestId("approved-summary")).toHaveCount(0);
  await expect(page.getByLabel("Select 2021\u00a0Synthetic study 1")).toHaveCount(0);
  });
});

test("a failed re-read of the papers keeps the dialog, the reason and the ticks", async ({ page }) => {
  await serveApprovedRun(page, { revision: 1 });
  await page.goto(TABLE);
  await page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true }).check();
  await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
  const reason = page.getByLabel("Reason (required)");
  await reason.fill("Typed reason");
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ error: "x", code: "internal" }, 500)));
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await page.waitForResponse((response) => response.url().endsWith(`${api}/topic/t1/paper`) && response.status() === 500);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(reason).toHaveValue("Typed reason");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true })).toBeChecked();
});

test("a failed background read of the vocabularies keeps the dialog and the reason", async ({ page }) => {
  await page.clock.install();
  await serveApprovedRun(page, { revision: 1 });
  await page.goto(TABLE);
  await page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true }).check();
  await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason (required)").fill("Typed reason");
  let reads = 0;
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => {
    reads += 1;
    return route.fulfill(json({ error: "x", code: "internal" }, 500));
  });
  await page.clock.fastForward(11 * 60_000);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  await expect.poll(async () => { await page.clock.runFor(5000); return reads; }, { timeout: 20000 }).toBeGreaterThanOrEqual(3);
  await page.clock.runFor(5000);
  await expect(dialog.getByLabel("Reason (required)")).toHaveValue("Typed reason");
  await expect(page.getByText("No extracted data is available")).toHaveCount(0);
});

test("a save and its re-read both failing keep the dialog and the reason", async ({ page }) => {
  await serveApprovedRun(page, { revision: 1 });
  await page.goto(TABLE);
  await page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true }).check();
  await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
  await page.getByLabel("Reason (required)").fill("Typed reason");
  await page.route(`**${api}/topic/t1/run/r1/approved-run*`, (route) => route.fulfill(json({ error: "x", code: "internal" }, 500)));
  await page.getByRole("dialog").getByRole("button", { name: /^Remove 2021\sSynthetic study 1$/ }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("didn’t go through");
  await expect(page.getByLabel("Reason (required)")).toHaveValue("Typed reason");
  await expect(page.getByRole("dialog").getByRole("alert")).not.toContainText(/reload|shows what is saved/);
});

test("a 503 on the approved version says so and offers Try again", async ({ page }) => {
  await serveApprovedRun(page, { revision: 1, removed: [removed("p2", "A letter, not a study")] });
  let down = true;
  await page.route(`**${api}/topic/t1/run/r1/approved-run*`, (route) => (down ? route.fulfill(json({ error: "x", code: "unavailable" }, 503)) : route.fallback()));
  await page.goto(TABLE);
  const summary = page.getByTestId("approved-summary");
  await expect(summary).toContainText("could not be read", { timeout: 15000 });
  down = false;
  await summary.getByRole("button", { name: "Try again" }).click();
  await expect(summary).toContainText("3 of 4 papers approved");
});

test("an unsealed run takes no change, and says only a sealed run can have an approved version", async ({ page }) => {
  await serveApprovedRun(page, { revision: 1, removed: [removed("p2", "A letter, not a study")], unsealed: true });
  await page.goto(TABLE);
  await expect(page.getByText(/this run isn’t sealed\. Choose another run\./)).toBeVisible();
  await expect(page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Remove \d+ from approved version/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Synthetic study 2\b/ }).click();
  await expect(page.getByTestId("removed-detail")).toBeVisible();
  await expect(page.getByRole("button", { name: "Put back" })).toHaveCount(0);
});

test("a 422 on save says only a sealed run can have an approved version", async ({ page }) => {
  await serveApprovedRun(page, { revision: 1 });
  await page.goto(TABLE);
  await page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true }).check();
  await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
  await page.getByLabel("Reason (required)").fill("Typed reason");
  await page.route(`**${api}/topic/t1/run/r1/approved-run`, (route) =>
    route.request().method() === "POST" ? route.fulfill(json({ error: "x", code: "incomplete" }, 422)) : route.fallback(),
  );
  await page.getByRole("dialog").getByRole("button", { name: /^Remove 2021\sSynthetic study 1$/ }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("this run isn’t sealed. Choose another run.");
  await expect(page.getByLabel("Reason (required)")).toHaveValue("Typed reason");
});

test("a save refused for a seal that no longer verifies says the run's records changed, and keeps the reason and selection", async ({ page }) => {
  const served = await serveApprovedRun(page, { revision: 1, sealBroken: true });
  await page.goto(TABLE);
  await page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true }).check();
  await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
  await page.getByLabel("Reason (required)").fill("Typed reason");
  await page.getByRole("dialog").getByRole("button", { name: /^Remove 2021\sSynthetic study 1$/ }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("records have changed since it was sealed");
  await expect(page.getByLabel("Reason (required)")).toHaveValue("Typed reason");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Select 2021\u00a0Synthetic study 1", { exact: true })).toBeChecked();
  expect(served.approved.revision).toBe(1);
});

test.describe("the chat", () => {
  test("with no agent connected says so, keeps the typed text, and looks like no error", async ({ page }) => {
    await serveApprovedRun(page, { sendRefusal: { status: 503, code: "unavailable" } });
    await page.goto(CHAT);
    const box = page.getByLabel("Message the agent");
    await box.fill("Which papers report sample sizes?");
    await page.getByLabel("Message the agent").press("Enter");
    await expect(page.getByText(/No agent is connected yet/)).toBeVisible();
    await expect(box).toHaveValue("Which papers report sample sizes?");
    await expect(page.getByRole("alert").filter({ hasText: "No agent" })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/working set|Request failed/i);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

  test("a 429 says to wait", async ({ page }) => {
    await serveApprovedRun(page, { sendRefusal: { status: 429, code: "rate_limited", headers: { "Retry-After": "30" } } });
    await page.goto(CHAT);
    await page.getByLabel("Message the agent").fill("Again?");
    await page.getByLabel("Message the agent").press("Enter");
    await expect(page.getByText(/rate limit/i)).toBeVisible();
    await expect(page.getByLabel("Message the agent")).toHaveValue("Again?");
  });

  test("a 500 is an error, not the no-agent line", async ({ page }) => {
    await serveApprovedRun(page, { sendRefusal: { status: 500, code: "internal" } });
    await page.goto(CHAT);
    await page.getByLabel("Message the agent").fill("Hello");
    await page.getByLabel("Message the agent").press("Enter");
    await expect(page.getByText(/not sent/i)).toBeVisible();
    await expect(page.getByText(/No agent is connected/)).toHaveCount(0);
  });

  test("an answer shows its cites, opens a proposal against the approved version, and applies it on one click", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 3, removed: [removed("p2", "A letter, not a study")] });
    served.messages.push(
      { topicId: "t1", runId: "r1", userId: "u1", seq: 1, role: "Member" as never, text: "Which papers should leave?", cites: [] },
      {
        topicId: "t1",
        runId: "r1",
        userId: "u1",
        seq: 2,
        role: "Agent" as never,
        text: "Two papers report no outcome of interest.",
        cites: [{ rowId: "s4", field: "Sample size" }],
        proposal: {
          baseRevision: 3,
          removed: [removed("p2", "A letter, not a study"), { paperId: "p4", why: "No outcome of interest", acts: [act("u1", "Produced", "2026-12-05T09:00:00Z")] }],
        },
      },
    );
    await page.goto(CHAT);
    await expect(page.getByTestId("chat-summary")).toContainText("3 of 4 papers");
    await expect(page.getByText("Two papers report no outcome of interest.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Papers to remove" })).toContainText("No outcome of interest");
    expect((await axe(page).analyze()).violations).toEqual([]);

    await expect(page.getByRole("button", { name: /2021\sSynthetic study 4: Sample size/ })).toBeVisible();
    await page.getByRole("button", { name: /Sample size/ }).click();
    await expect(page.getByRole("dialog")).toContainText("We enrolled 120 adults.");
    await page.keyboard.press("Escape");

    expect(served.posted.approvedRun).toHaveLength(0);
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText("Applied.")).toBeVisible();
    const body = served.posted.approvedRun[0] as { expectedRevision: number; removed: Removal[] };
    expect(body.expectedRevision).toBe(3);
    expect(body.removed.map((r) => r.paperId)).toEqual(["p2", "p4"]);
    expect(body.removed[1]!.acts.map((a) => a.act)).toEqual(["Produced", "Confirmed"]);
  });

  test("a put-back in a proposal shows who removed the paper and why", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 3, removed: [removed("p2", "A letter, not a study")] });
    served.messages.push({ topicId: "t1", runId: "r1", userId: "u1", seq: 1, role: "Agent" as never, text: "Put p2 back.", cites: [], proposal: { baseRevision: 3, removed: [] } });
    await page.goto(CHAT);
    const putBack = page.getByRole("region", { name: "Papers to put back" });
    await expect(putBack).toContainText(`${tagged("u2", "Dana Ortiz")} removed it`);
    await expect(putBack).toContainText("A letter, not a study");
  });

  test("an unsealed run's proposal shows the sealed-run line and no Apply", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 3, removed: [], unsealed: true });
    served.messages.push({ topicId: "t1", runId: "r1", userId: "u1", seq: 1, role: "Agent" as never, text: "Remove p4.", cites: [], proposal: { baseRevision: 3, removed: [{ paperId: "p4", why: "Off topic", acts: [act("u1", "Produced", "2026-12-05T09:00:00Z")] }] } });
    await page.goto(CHAT);
    await expect(page.getByText("this run isn’t sealed. Choose another run.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Apply" })).toHaveCount(0);
  });

  test("a cite names its paper with the clash letter", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 3, surname: "Smith" });
    served.messages.push({ topicId: "t1", runId: "r1", userId: "u1", seq: 1, role: "Agent" as never, text: "One value.", cites: [{ rowId: "s4", field: "Sample size" }] });
    await page.goto(CHAT);
    await expect(page.getByRole("button", { name: /2021d\sSmith: Sample size/ })).toBeVisible();
  });

  test("a proposal made against an older version offers no Apply", async ({ page }) => {
    const served = await serveApprovedRun(page, { revision: 4, removed: [] });
    served.messages.push(
      { topicId: "t1", runId: "r1", userId: "u1", seq: 1, role: "Agent" as never, text: "Remove p4.", cites: [], proposal: { baseRevision: 3, removed: [{ paperId: "p4", why: "Off topic", acts: [act("u1", "Produced", "2026-12-05T09:00:00Z")] }] } },
    );
    await page.goto(CHAT);
    await expect(page.getByTestId("proposal-stale")).toBeVisible();
    await expect(page.getByText(/Remove 2021\sSynthetic study 4/)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Papers to put back" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Apply" })).toHaveCount(0);
  });
});
