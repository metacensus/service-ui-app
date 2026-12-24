import { apiPrefix as api } from "@metacensus/library-api";
import { methodology, question } from "../src/features/analysis/model/fixtures";
import { expect, test } from "./app";

test.use({ signedIn: true });

test("a reload returns the walk to the criterion in the address", async ({ page }) => {
  const path = `**${api}/topic/t1/question/q1`;
  await page.route(path, (route) => route.fulfill({ json: { ...question, id: "q1", paperIds: ["p1"] } }));
  await page.route(`**${api}/methodology/*`, (route) => route.fulfill({ json: methodology }));
  await page.route(`${path}/grade?*`, (route) => route.fulfill({ json: { items: [] } }));
  await page.route(`${path}/answer?*`, (route) => route.fulfill({ json: { items: [] } }));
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
  await page.getByRole("button", { name: "Criterion 1 of 3" }).click();
  await page.getByRole("menuitem", { name: /^2\./ }).click();
  await expect(page.getByRole("button", { name: "Criterion 2 of 3" })).toBeVisible();
  await expect(page).toHaveURL(/criterion=/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Criterion 2 of 3" })).toBeVisible();
});
