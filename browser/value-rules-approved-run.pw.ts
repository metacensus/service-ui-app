import { apiPrefix as api, type JudgmentCreateRequest } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";
import { act, json, serveApprovedRun, type Removal } from "./approvedRunApi";

// A run with an approved version whose values the rules made: Data and Review keep their approved-version controls with a value's rules open.
test.use({ signedIn: true, tolerated: [`${api}/topic/t1/run/r1/approved-run`, `${api}/topic/t1/runs/r1/working-set`] });

const removed: Removal = { paperId: "p2", why: "A letter, not a study", acts: [act("u2", "Confirmed", "2026-12-01T17:00:00Z")] };
const rule = { rule: "events_from_arm_counts", version: "v1", evidenceKeys: ["a1"] };

/** Every paper's one finding is a count the rule made from the paper's own quote; the review set covers it. */
const serveRules = async (page: Page, options: Parameters<typeof serveApprovedRun>[1] = {}) => {
  const served = await serveApprovedRun(page, options);
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result/res(\\d+)$`), (route) => {
    const n = Number(route.request().url().match(/res(\d+)$/)![1]);
    return route.fulfill(
      json({
        id: `res${n}`,
        paperId: `p${n}`,
        schemaVersion: "s1",
        evidence: [{ key: "a1", kind: "Quote", ref: "", at: "Methods", text: "We enrolled 120 adults." }],
        rows: [{ entity: "Study", key: `s${n}`, parentKey: "", cells: [{ field: "Sample size", values: [{ kind: "Number", number: "120" }], evidenceKeys: [], derivations: [rule] }] }],
      }),
    );
  });
  await page.route(new RegExp(`${api}/topic/t1/run/r1/review-set(\\?.*)?$`), (route) =>
    route.fulfill(
      json({
        items: [1, 2, 3, 4].map((n) => ({
          id: `rs${n}`,
          topicId: "t1",
          runId: "r1",
          paperId: `p${n}`,
          reviewItems: [{ key: "k0", kind: "value", selected: true, mandatory: true, seconds: 0, summary: `Sample size of study ${n}`, evidenceKeys: [], covers: [{ rowKey: `s${n}`, field: "Sample size" }] }],
        })),
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) => route.fulfill(json({ items: [] })));
  return served;
};

test("Data counts the approved papers and removes one while a value's rules are open", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const served = await serveRules(page, { revision: 1, removed: [removed] });
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await expect(page.getByTestId("approved-summary")).toContainText("3 of 4 papers approved");
  await page.getByRole("button", { name: /Synthetic study 1/ }).click();
  await page.getByRole("treeitem").first().click();
  await page.getByRole("button", { name: "120", exact: true }).click();
  const panel = page.locator("section", { has: page.getByRole("button", { name: "Close evidence" }) }).last();
  await expect(panel.getByRole("heading", { name: "How the extraction reached this value" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: /^events_from_arm_counts\s*v1$/ })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);

  await expect(page.getByTestId("approved-summary")).toContainText("3 of 4 papers approved");
  await page.getByLabel("Select 2021\u00a0Synthetic study 3").check();
  await page.getByRole("button", { name: "Remove 1 from approved version" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason (required)").fill("Duplicate cohort");
  await dialog.getByRole("button", { name: /^Remove 2021\sSynthetic study 3$/ }).click();
  await expect(page.getByTestId("approved-summary")).toContainText("2 of 4 papers approved");
  await expect(panel.getByRole("heading", { name: "How the extraction reached this value" })).toBeVisible();
  expect((served.posted.approvedRun.at(-1) as { removed: Removal[] }).removed.map((r) => r.paperId)).toEqual(["p2", "p3"]);
});

test("Review lists the approved papers only, and a decision is recorded, with a value's rules in view", async ({ page }) => {
  await serveRules(page, { revision: 1, removed: [removed] });
  await page.goto("/topics/t1/topic-review");
  const only = page.getByLabel("Approved papers only");
  await expect(only).toBeChecked();
  await expect(page.getByTestId("review-progress")).toContainText("3 left · 0 of 3 decided");
  await only.uncheck();
  await expect(page.getByTestId("review-progress")).toContainText("4 left · 0 of 4 decided");
  await only.check();

  let posted: JudgmentCreateRequest | undefined;
  await page.route(`**${api}/topic/t1/run/r1/judgment`, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted = route.request().postDataJSON();
    return route.fulfill(json({ id: "j1", ...posted, userId: "u1" }));
  });
  await page.goto(`/topics/t1/topic-review/units/${encodeURIComponent("p1 k0")}`);
  const detail = page.getByTestId("value-detail");
  await expect(detail.getByRole("heading", { name: "How the extraction reached this value" })).toBeVisible();
  await expect(detail.getByRole("heading", { name: /events_from_arm_counts/ })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
  await page.getByLabel("Confirm").check();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review$/);
  expect(posted).toMatchObject({ topicId: "t1", runId: "r1", itemKey: "k0", acts: [{ act: "Confirmed" }] });
});

test("a task of a removed paper still says it is out of the approved version", async ({ page }) => {
  await serveRules(page, { revision: 1, removed: [removed] });
  await page.goto(`/topics/t1/topic-review/units/${encodeURIComponent("p2 k0")}`);
  await expect(page.getByTestId("task-page-message")).toContainText("approved version");
});
