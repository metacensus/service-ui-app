import { apiPrefix as api, MethodologyCriterion_Reason, type Answer, type Methodology } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { methodology, question } from "../src/features/analysis/model/fixtures";
import { expect, test } from "./app";

test.use({ signedIn: true });

/** The doubles of a one-paper walk over `asks`, with the member's `saved` answers. */
async function walk(page: Page, asks: Methodology = methodology, saved: Answer[] = []) {
  const path = `**${api}/topic/t1/question/q1`;
  await page.route(path, (route) => route.fulfill({ json: { ...question, id: "q1", paperIds: ["p1"] } }));
  await page.route(`**${api}/methodology/*`, (route) => route.fulfill({ json: asks }));
  await page.route(`${path}/grade?*`, (route) => route.fulfill({ json: { items: [] } }));
  await page.route(`${path}/answer?*`, (route) => route.fulfill({ json: { items: saved } }));
  await page.route(`**${api}/topic/t1/paper/p1`, (route) =>
    route.fulfill({
      json: {
        id: "p1",
        topicId: "t1", publicationId: "pub1", authorId: "u1",
        publication: { title: "Sleep", authors: [], published: { year: "2021", month: "", day: "", season: "", medlineDate: "" } },
      },
    }),
  );
}

test("a reload returns the walk to the criterion in the address", async ({ page }) => {
  await walk(page);
  await page.goto("/topics/t1/topic-analysis/questions/q1/papers/p1");
  await page.getByRole("button", { name: "Criterion 1 of 3" }).click();
  await page.getByRole("menuitem", { name: /^2\./ }).click();
  await expect(page.getByRole("button", { name: "Criterion 2 of 3" })).toBeVisible();
  await expect(page).toHaveURL(/criterion=/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Criterion 2 of 3" })).toBeVisible();
});

test("a reason typed first on a walk with no criterion in its address keeps focus and text", async ({ page }) => {
  // The first criterion holds a saved rating that needs a reason, so the walk opens on it,
  // and the reason's first keystroke completes it.
  const asking = structuredClone(methodology);
  const first = asking.groups[0].criteria[0];
  first.reason = MethodologyCriterion_Reason.Required;
  const rated: Answer = {
    topicId: "t1", questionId: "q1", paperId: "p1", userId: "u1",
    criterionId: first.criterionId,
    value: asking.scales.find((scale) => scale.scaleId === first.scaleId)!.options[0].value,
    reason: "",
    anchors: [],
  };
  await walk(page, asking, [rated]);
  await page.goto("/topics/t1/topic-analysis/questions/q1/papers/p1");
  const reason = page.getByLabel("Its reason");
  await reason.click();
  await page.keyboard.type("Small cohort");
  await expect(page).toHaveURL(/criterion=/);
  await expect(reason).toBeFocused();
  await expect(reason).toHaveValue("Small cohort");
});
