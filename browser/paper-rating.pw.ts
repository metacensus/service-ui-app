import { apiPrefix as api, MethodologyCriterion_Reason, type Answer } from "@metacensus/library-api";
import { methodology, question } from "../src/features/analysis/model/fixtures";
import { expect, test } from "./app";

test.use({ signedIn: true });

test("a rating saves in place and Next advances the criterion", async ({ page }) => {
  const method = structuredClone(methodology);
  method.groups[0].criteria[0].reason = MethodologyCriterion_Reason.Optional;
  const path = `**${api}/topic/t1/question/q1`;
  await page.route(path, (route) => route.fulfill({ json: { ...question, id: "q1", paperIds: ["p1"] } }));
  await page.route(`**${api}/methodology/*`, (route) => route.fulfill({ json: method }));
  await page.route(`${path}/grade?*`, (route) => route.fulfill({ json: { items: [] } }));
  let saved: Answer | undefined;
  await page.route(`${path}/answer?*`, (route) => route.fulfill({ json: { items: saved ? [saved] : [] } }));
  await page.route(`${path}/answer`, (route) => {
    saved = { ...route.request().postDataJSON(), userId: "u1" };
    return route.fulfill({ json: saved });
  });
  await page.route(`**${api}/topic/t1/paper/p1`, (route) =>
    route.fulfill({
      json: {
        id: "p1",
        topicId: "t1", publicationId: "pub1", authorId: "u1",
        publication: { title: "Sleep", authors: [], published: { year: "2021", month: "", day: "", season: "", medlineDate: "" } },
      },
    }),
  );
  await page.goto("/topics/t1/topic-analysis/questions/q1/papers/p1");
  const low = page.getByRole("radio", { name: "Low" });
  await low.click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(low).toBeChecked();
  await expect(low).toBeFocused();
  await expect(page).toHaveURL(/criterion=/);
  await expect(page.getByRole("button", { name: "Criterion 1 of 3" })).toBeVisible();
  await page.getByLabel(/^Reason for/).fill("Clear selection rules.");
  await page.getByRole("button", { name: "Next criterion", exact: true }).click();
  const second = page.getByRole("button", { name: "Criterion 2 of 3" });
  await expect(second).toBeVisible();
  await expect.poll(() => saved).toMatchObject({ value: "low", reason: "Clear selection rules." });
  await page.reload();
  await expect(second).toBeVisible();
});
